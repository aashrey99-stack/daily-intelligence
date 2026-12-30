const V='di-2',SHELL=['./','index.html','platform.js','manifest.webmanifest','icon-180.png','logo.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!=V&&x.startsWith('di-')).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
/* newest copy when online, last saved copy when offline */
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!='GET'||(u.origin!=location.origin&&!/^fonts\./.test(u.hostname)))return;
 e.respondWith(fetch(e.request).then(r=>{if(r.ok||r.type=='opaque'){const c=r.clone();e.waitUntil(caches.open(V).then(x=>x.put(e.request,c)))}return r}).catch(async()=>await caches.match(e.request,{ignoreSearch:true})||Response.error()))});
