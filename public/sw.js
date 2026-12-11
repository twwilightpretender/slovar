// Vite injects the content hash and required files of the production shell.
const BUILD = 'slovar-shell-build';
const SHELL = /* build shell */ [];
const scope = self.registration.scope;
const PREFIX='slovar-scoped-shell:'+encodeURIComponent(scope)+':';
const CACHE=PREFIX+BUILD;
const index = new URL('index.html', scope).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map(file => new Request(new URL(file, scope), {cache:'reload'})));
    // Wait for all pages of the preceding version to close. Never invalidate their lazy assets.
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const prior = (await caches.keys()).filter(key => key.startsWith(PREFIX) && key !== CACHE);
    // A failed/interrupted addAll can leave an empty named cache. Keep the
    // newest complete predecessor for lazy assets, including on rollback.
    let retained = false;
    for (const key of prior.reverse()) {
      if (!retained && await (await caches.open(key)).match(index)) retained = true;
      else await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(scope) || (request.url.startsWith(new URL('fr/', scope).href) || request.url.startsWith(new URL('de/', scope).href) || request.url.startsWith(new URL('en/', scope).href) || request.url.startsWith(new URL('en-lex/', scope).href) || request.url.startsWith(new URL('en-plus/', scope).href))) return;
  const path = new URL(request.url).pathname;
  const root = new URL(scope).pathname;
  if (request.mode === 'navigate' && (path === root || path === root+'index.html')) {
    // Serve a coherent shell. The browser checks sw.js independently.
    event.respondWith(caches.open(CACHE).then(cache => cache.match(index)).then(hit => hit || fetch(request)));
    return;
  }
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(request);
    if (hit) return hit;
    if (path.startsWith(root+'assets/')) {
      for (const name of (await caches.keys()).filter(key => key.startsWith(PREFIX) && key !== CACHE).reverse()){
        const previous = await (await caches.open(name)).match(request);
        if (previous) return previous;
      }
    }
    return fetch(request);
  })());
});
