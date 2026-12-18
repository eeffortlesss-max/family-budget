// sw.js — «сервис-воркер»: запоминает файлы приложения, чтобы оно открывалось без интернета.
const CACHE = 'family-budget-v1';
const FILES = ['./', './index.html', './style.css', './app.js', './logic.js', './store.js', './manifest.json', './icons/icon-192.png', './icons/icon-512.png'];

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
  if (new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
});
