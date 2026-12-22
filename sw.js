// Keeps the whole app on the phone so it opens offline.
// Opens from the saved copy at once and fetches a fresh one for next time.
const CACHE = 'tape-deck-v1';
const FILES = ['./', 'manifest.webmanifest', 'js/audio.js', 'js/deck.js', 'vendor/three/three.module.js', 'vendor/three/three.core.js',
  'vendor/three/addons/geometries/RoundedBoxGeometry.js', 'vendor/three/addons/utils/BufferGeometryUtils.js',
  'fonts/michroma-latin-400-normal.woff2', 'fonts/permanent-marker-latin-400-normal.woff2', 'fonts/barlow-condensed-latin-600-normal.woff2',
  'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('tape-deck-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const fresh = fetch(e.request, { cache: 'no-cache' }).then(async r => { if (r.ok) (await caches.open(CACHE)).put(e.request, r.clone()); return r });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fresh));
});
