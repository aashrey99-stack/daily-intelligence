/* Newest copy when online, last saved copy when offline. Only the app's own files are kept here, never your data. */
const V = 'circle-6', SHELL = ['./', 'index.html', 'app.css', 'platform.js', 'core.js', 'demo.js', 'store.js', 'ai.js', 'ui.js', 'manifest.webmanifest', 'icon-180.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x.startsWith('circle-')).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(V).then(x => x.put(e.request, c))); } return r; }).catch(async () => await (await caches.open(V)).match(e.request, { ignoreSearch: true }) || Response.error())); });
