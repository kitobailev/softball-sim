// Keeps a copy of the game on the phone, so it opens with no signal. vite.config.ts fills in the list when it builds.
const CACHE = 'softball-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches.keys()
      .then((all) => Promise.all(all.filter((k) => k.startsWith('softball-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // The page comes from the network when there is one, so updates arrive. Everything else has its version in its name.
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('./', { cacheName: CACHE, ignoreVary: true })));
  else e.respondWith(caches.match(e.request, { cacheName: CACHE, ignoreSearch: true, ignoreVary: true }).then((hit) => hit ?? fetch(e.request)));
});
