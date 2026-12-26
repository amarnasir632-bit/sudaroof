const C='sudaroof-v3',F=['index.html','app.js','logic.js','seed.js','manifest.json','fonts.css'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F))));
self.addEventListener('fetch',e=>e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request))));
