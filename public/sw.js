// سوداروف PWA: شبكة أولًا حتى لا يبقى إصدار قديم، وكاش احتياطي دون اتصال.
// عند كل نشر يرفع رقم الإصدار هنا؛ activate يحذف الكاشات القديمة كلها.
const C = 'sudaroof-v5-20261226-2';
const F = ['index.html', 'app.js', 'logic.js', 'seed.js', 'sync-core.js', 'sync.js',
  'manifest.json', 'fonts.css', 'logo.svg'];
self.addEventListener('install', e => e.waitUntil(
  caches.open(C).then(c => c.addAll(F)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== C).map(k => caches.delete(k))))
    .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(C).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r ||
    (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
