// Keeps a copy of the game on the phone, so it opens with no signal. vite.config.ts fills in the list when it builds.
const CACHE = 'softball-__VERSION__';
const FILES = __FILES__;

async function keep() {
  const cache = await caches.open(CACHE);
  // The page itself has no version in its name, so ask for it afresh. If it is not the page for these files, the site is halfway through changing. Try again next time.
  await cache.addAll(FILES.map((f) => (f === './' ? new Request(f, { cache: 'reload' }) : f)));
  const page = await (await cache.match('./')).text();
  if (!page.includes(FILES.find((f) => f.startsWith('assets/index-') && f.endsWith('.js')))) {
    await caches.delete(CACHE);
    throw new Error('The page is from another version');
  }
}
/** Keeps the version before this one too, as the game may still be open on it. */
async function tidy() {
  const others = (await caches.keys()).filter((k) => k.startsWith('softball-') && k !== CACHE);
  await Promise.all(others.slice(0, -1).map((k) => caches.delete(k)));
  await self.clients.claim();
}
async function page(request) {
  const kept = () => caches.match('./', { cacheName: CACHE, ignoreVary: true });
  try {
    // From the network when there is one, so updates arrive, and never an old copy the browser has put by.
    const got = await fetch(new Request(request, { cache: 'no-cache' }));
    return got.status >= 400 ? ((await kept()) ?? got) : got;
  } catch {
    return (await kept()) ?? Response.error();
  }
}
async function file(request) {
  const how = { ignoreSearch: true, ignoreVary: true };
  // Everything has its version in its name, so a copy from the version before is the right one for a game still open on it.
  return (await caches.match(request, { cacheName: CACHE, ...how })) ?? (await caches.match(request, how)) ?? fetch(request);
}

self.addEventListener('install', (e) => e.waitUntil(keep().then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(tidy()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || e.request.cache === 'no-store' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(e.request.mode === 'navigate' ? page(e.request) : file(e.request));
});
