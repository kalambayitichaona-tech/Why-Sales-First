// Network first, so updates show at once; the saved copy is used when offline.
const CACHE = 'why-sales-v1';
const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
const FILES = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'sample-sales.csv'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(FILES);
    await c.put(XLSX_URL, await fetch(XLSX_URL, { mode: 'no-cors' }));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const url = e.request.url;
  if (e.request.method !== 'GET' || (url !== XLSX_URL && !url.startsWith(self.location.origin))) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok || res.type === 'opaque') {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy)));
    }
    return res;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
