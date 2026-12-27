// Network first, so updates show at once; the saved copy is used when offline.
const CACHE = 'why-sales-v5';
const XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
const REPORT_URLS = [
  'https://cdn.jsdelivr.net/npm/jspdf@4.2.1/dist/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/pptxgenjs@4.0.1/dist/pptxgen.bundle.js'
];
const FILES = ['./', 'index.html', 'app.js', 'board.js', 'report.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'sample-sales.csv'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(FILES);
    for (const url of [XLSX_URL, ...REPORT_URLS]) await c.put(url, await fetch(url, { mode: 'no-cors' }));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const url = e.request.url;
  if (e.request.method !== 'GET' || (url !== XLSX_URL && !REPORT_URLS.includes(url) && !url.startsWith(self.location.origin))) return;
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok || res.type === 'opaque') {
      const copy = res.clone();
      e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy)));
    }
    return res;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
