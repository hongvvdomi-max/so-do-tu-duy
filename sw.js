// Lưu sẵn mọi tệp để app chạy cả khi không có mạng.
// Khi sửa app, tăng số phiên bản để iPhone tải bản mới.
const V = 'sodo-v2';
const FILES = ['./', 'index.html', 'fonts.css', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',  "fonts/be-vietnam-pro-latin-400-normal.woff2",  "fonts/be-vietnam-pro-latin-500-normal.woff2",  "fonts/be-vietnam-pro-latin-600-normal.woff2",  "fonts/be-vietnam-pro-latin-700-normal.woff2",  "fonts/be-vietnam-pro-vietnamese-400-normal.woff2",  "fonts/be-vietnam-pro-vietnamese-500-normal.woff2",  "fonts/be-vietnam-pro-vietnamese-600-normal.woff2",  "fonts/be-vietnam-pro-vietnamese-700-normal.woff2"];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  // Trang chính: thử mạng trước để nhận bản mới, mất mạng thì dùng bản đã lưu.
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => { const c = res.clone(); caches.open(V).then(x => x.put('./', c)); return res; }).catch(() => caches.match('./')));
    return;
  }
  e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); return res; })));
});
