// sw.js — «сервис-воркер»: запоминает файлы приложения, чтобы оно открывалось без интернета.
const CACHE = 'family-budget-v2';
const FILES = ['./', './index.html', './style.css', './app.js', './logic.js', './store.js', './firebase-store.js', './firebase-config.js', './manifest.json', './icons/icon-192.png', './icons/icon-512.png'];

// При установке кладём все файлы в кэш.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
  self.skipWaiting();
});
// Убираем старые кэши.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
});
// Отдаём файл из кэша, а если его нет — идём в сеть. Запросы к Firebase (другие сайты) не трогаем.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const isFirebaseSdk = url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/');
  if (url.origin !== location.origin && !isFirebaseSdk) return;
  // Файлы Firebase SDK запоминаем при первом скачивании, чтобы без интернета тоже открывалось.
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
    if (isFirebaseSdk && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  })));
});
