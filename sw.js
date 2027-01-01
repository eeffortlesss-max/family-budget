// sw.js — «сервис-воркер»: запоминает файлы приложения, чтобы оно открывалось без интернета.
const CACHE = 'family-budget-v46';
const FILES = ['./', './index.html', './style.css', './app.js', './logic.js', './sms-logic.js', './food-data.js', './food-more.js', './food-howto.js', './food-ui.js', './date-logic.js', './date-ui.js', './charts.js', './store.js', './firebase-store.js', './firebase-config.js', './manifest.json', './icons/icon-192.png', './icons/icon-512.png', './icons/sheriff.png'];
// Файлы Firebase заранее кладём в кэш, чтобы приложение открылось без сети даже в первый раз.
const SDK = ['app', 'auth', 'firestore'].map((n) => `https://www.gstatic.com/firebasejs/10.14.1/firebase-${n}.js`);

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // 'reload' — берём свежие файлы мимо кэша браузера
    await c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
    // Если Google недоступен прямо сейчас — не страшно, закэшируются при первом использовании.
    await Promise.all(SDK.map((u) => c.add(u).catch(() => {})));
  })());
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim(); // сразу берём под контроль уже открытую страницу
  })());
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const isSdk = url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/');
  if (url.origin !== location.origin && !isSdk) return; // остальное (сам Firebase) не трогаем

  if (isSdk) {
    // Файлы SDK не меняются (версия в адресе): сначала кэш, при первом скачивании запоминаем.
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  // Свои файлы: сначала сеть (чтобы обновления подхватывались), если сети нет — из кэша.
  // cache: 'no-cache' — браузер каждый раз спрашивает у сервера, не изменился ли файл (быстро, но без устаревшего кэша).
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request)));
});
