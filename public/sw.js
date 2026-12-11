// Vite injects the content hash and required files of the production shell.
const BUILD = 'slovar-shell-build';
const SHELL = /* build shell */ [];
const scope = self.registration.scope;
const PREFIX='slovar-scoped-shell:'+encodeURIComponent(scope)+':';
const CACHE=PREFIX+BUILD;
const META='slovar-scoped-shell-meta:'+encodeURIComponent(scope);
const index = new URL('index.html', scope).href;
const stateKey = new URL('__slovar_shell_state__', scope).href;

async function shellState() {
  try {
    const state = await (await caches.match(stateKey, {cacheName:META}))?.json();
    if (typeof state?.active === 'string' && state.active.startsWith(PREFIX) &&
        (state.previous === null || typeof state.previous === 'string' && state.previous.startsWith(PREFIX))) return state;
  } catch { /* Missing or unreadable metadata can be rebuilt on activation. */ }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map(file => new Request(new URL(file, scope), {cache:'reload'})));
    // Wait for all pages of the preceding version to close. Never invalidate their lazy assets.
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    if (!await caches.match(index, {cacheName:CACHE})) throw Error('Incomplete Slovar shell');
    const prior = (await caches.keys()).filter(key => key.startsWith(PREFIX) && key !== CACHE);
    const state = await shellState();
    // Cache order is only a migration fallback for workers without activation metadata.
    const candidates = state ? [state.active, state.previous] : [...prior].reverse();
    let previous = null;
    for (const name of candidates) {
      if (prior.includes(name) && await caches.match(index, {cacheName:name})) {
        previous = name;
        break;
      }
    }
    await self.clients.claim();
    const meta = await caches.open(META);
    await meta.put(stateKey, new Response(JSON.stringify({active:CACHE, previous})));
    await Promise.allSettled(prior.filter(name => name !== previous).map(name => caches.delete(name)));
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
      const state = await shellState();
      if (state?.active === CACHE && state.previous) {
        const previous = await caches.match(request, {cacheName:state.previous});
        if (previous) return previous;
      }
    }
    return fetch(request);
  })());
});
