const CACHE_NAME = 'tazkiyah-akhlaq-studio-v1.0.3';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css?v=1.0.2',
  './js/app.js?v=1.0.3',
  './data/tazkiyah-akhlaq.json',
  './assets/pattern-header.svg?v=1.0.2',
  './assets/pattern-page.svg?v=1.0.2',
  './assets/pattern-nav.svg?v=1.0.2',
  './icons/header-logo.png?v=1.0.1',
  './icons/header-logo.png',
  './icons/icon-152.png',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200) {
          const clone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return networkResponse;
      })
      .catch(() => caches.match(request))
  );
});
