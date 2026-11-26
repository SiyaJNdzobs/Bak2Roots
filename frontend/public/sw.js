const C='b2r-v1';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['/','/offline'])))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;const u=new URL(e.request.url);
if(u.pathname.startsWith('/api/bookings')||u.pathname==='/api/emergency'){e.respondWith(fetch(e.request).then(r=>{const k=r.clone();caches.open(C).then(c=>c.put(e.request,k));return r}).catch(()=>caches.match(e.request)));return}
if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>caches.match('/offline').then(r=>r||caches.match('/'))))}});
