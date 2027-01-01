// Offline support. Each release is downloaded whole into its own cache, so a phone
// never runs a mix of old and new files. It shows up on the next visit.
// `node test.mjs` checks VERSION and prints the right one after a change.
const VERSION = 'b9d6b1aa';
const CACHE = `campfire-${VERSION}`;
const FILES = ['./', 'style.css', 'app.js', 'chords.js', 'notes.bin', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(FILES.map(async f => {
      // The version in the address gets past copies cached along the way.
      const r = await fetch(`${f}?v=${VERSION}`, { cache: 'reload' });
      if (!r.ok) throw new Error(`${f}: ${r.status}`);
      await cache.put(f, r);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('campfire-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    return (await cache.match(e.request, { ignoreSearch: true })) ?? fetch(e.request);
  })());
});
