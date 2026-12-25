/*
 * FB Download Hub service worker.
 *
 * Deliberately narrow: it only makes the installed app openable offline and
 * keeps built assets warm. Every request that carries real work — server
 * functions, /api/ download and conversion routes, dev-server modules — is
 * passed straight to the network so downloads and processing never see a
 * cached or intercepted response.
 */

const CACHE = "fb-download-hub-v1";
const SHELL = "/";

// Only these same-origin paths are ever stored in the cache.
const CACHEABLE = [/^\/assets\//, /^\/icons\//, /^\/wasm\//];
// Never touched, so server functions and media proxies always hit the network.
const PASSTHROUGH = [/^\/api\//, /^\/src\//, /^\/@vite\//, /^\/@id\//, /^\/node_modules\//, /^\/_server/, /^\/__server/];

self.addEventListener("install", event => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then(cache => cache.add(new Request(SHELL, { cache: "reload" })))
      .catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", event => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

function isSameOrigin(url) {
  return url.origin === self.location.origin;
}

function shouldPassThrough(url) {
  return PASSTHROUGH.some(pattern => pattern.test(url.pathname));
}

function isCacheable(url) {
  return CACHEABLE.some(pattern => pattern.test(url.pathname));
}

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (!isSameOrigin(url) || shouldPassThrough(url)) return;

  // Navigations: always try the network first so the app never shows a stale page.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(SHELL, copy)).catch(() => undefined);
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then(hit => hit || caches.match(SHELL))
            .then(hit => hit || Response.error())
        )
    );
    return;
  }

  // Built assets: serve from cache when present, refresh in the background.
  if (isCacheable(url)) {
    event.respondWith(
      caches.match(request).then(cached => {
        const network = fetch(request)
          .then(response => {
            if (response && response.status === 200) {
              const copy = response.clone();
              caches.open(CACHE).then(cache => cache.put(request, copy)).catch(() => undefined);
            }
            return response;
          })
          .catch(() => cached);
        return cached || network;
      })
    );
  }
});
