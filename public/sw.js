/* StarRoam PWA Offline Service Worker (production-only registration) */
const SHELL_CACHE = 'starroam-shell-v1';
const ASSET_CACHE = 'starroam-assets-v1';
const KNOWN_CACHES = new Set([SHELL_CACHE, ASSET_CACHE]);

const IMMUTABLE_ASSET_RE = /\/assets\/.*\.(?:js|mjs|css|wasm)$/i;
const MEDIA_ASSET_RE = /\.(?:glb|gltf|wasm|svg|png|webp|woff2?)$/i;
const NETWORK_FIRST_RE = /\.(?:html|webmanifest)$/i;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(['./', './favicon.svg', './manifest.webmanifest']))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !KNOWN_CACHES.has(key))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request);
    if (cached) {
      return cached;
    }
    if (request.mode === 'navigate') {
      const shellFallback = await cache.match('./');
      if (shellFallback) {
        return shellFallback;
      }
    }
    throw error;
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }
  const response = await fetch(request);
  if (response && response.ok && response.type === 'basic') {
    cache.put(request, response.clone()).catch(() => undefined);
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) {
    return;
  }

  const pathname = url.pathname;
  if (
    request.mode === 'navigate' ||
    NETWORK_FIRST_RE.test(pathname) ||
    pathname.endsWith('/manifest.json')
  ) {
    event.respondWith(networkFirst(request, SHELL_CACHE));
    return;
  }

  if (IMMUTABLE_ASSET_RE.test(pathname) || MEDIA_ASSET_RE.test(pathname)) {
    event.respondWith(cacheFirst(request, ASSET_CACHE));
  }
});
