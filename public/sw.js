// Bump on any change to the caching rules; old caches are deleted on activation.
const VERSION = 'v1';
const CACHE = `hybrid-inspect-${VERSION}`;

// The app shell, the hashed bundles it references and the demo photos, so a first visit is enough to work offline.
async function precache() {
  const cache = await caches.open(CACHE);
  const html = await (await fetch('/', { cache: 'no-store' })).text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  const cases = await (await fetch('/demo/cases.json')).json().catch(() => []);
  const demo = Array.isArray(cases) ? cases.map((c) => c.file).filter((f) => typeof f === 'string' && f.startsWith('/demo/')) : [];
  await cache.addAll(['/', ...assets, '/demo/cases.json', ...demo].filter((v, i, a) => a.indexOf(v) === i));
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('hybrid-inspect-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Module scripts carry an Origin header and the server answers with Vary, which would miss every entry.
const MATCH = { ignoreVary: true };

async function fromCache(request) {
  const cached = await caches.match(request, MATCH);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
  return response;
}

async function fromNetwork(request, fallback) {
  try {
    const response = await fetch(request);
    if (response.ok) (await caches.open(CACHE)).put(fallback ?? request, response.clone());
    return response;
  } catch (error) {
    const cached = await caches.match(fallback ?? request, MATCH);
    if (cached) return cached;
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  // Firebase, App Check and Google APIs are cross-origin; Hosting's reserved paths start with /__/.
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/__/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fromNetwork(request, '/'));
  } else if (url.pathname.startsWith('/demo/') && url.pathname.endsWith('.json')) {
    // Demo data can change between deploys without a new VERSION; the cached copy is only the offline fallback.
    event.respondWith(fromNetwork(request));
  } else if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/demo/')) {
    event.respondWith(fromCache(request));
  }
});
