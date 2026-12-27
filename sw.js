// Lưu sẵn mọi tệp để app chạy cả khi không có mạng.
// Khi sửa app, tăng số phiên bản để iPhone tải bản mới.
const V = 'sodo-v17';
const F = ['latin', 'vietnamese'].flatMap(s => ['400-normal', '500-normal', '600-normal', '700-normal', '400-italic', '700-italic'].map(w => `fonts/be-vietnam-pro-${s}-${w}.woff2`));
const FILES = ['./', 'index.html', 'css/fonts.css', 'css/app.css', 'js/icons.js', 'js/app.js', 'js/export.js', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', ...F];
// Thư viện PDF và phông chữ cho PDF: tải ngầm, không bắt buộc
const LATER = ['vendor/jspdf.umd.min.js', ...['Regular', 'Medium', 'SemiBold', 'Bold', 'Italic', 'BoldItalic'].map(w => `pdf-fonts/BeVietnamPro-${w}.ttf`)];
// Tải bản mới: luôn lấy thẳng từ máy chủ (không dùng bản lưu tạm cũ). Tải đủ hết mới thay bản cũ;
// rớt mạng giữa chừng thì bản cũ vẫn giữ nguyên và chạy bình thường.
const fresh = f => fetch(f + (f.includes('?') ? '&' : '?') + 'v=' + V, {cache: 'no-store'}).then(r => { if (!r.ok) throw new Error(f); return r; });
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(FILES.map(f => fresh(f).then(r => c.put(f, r))))
    .then(() => { Promise.all(LATER.map(f => caches.match(f).then(hit => hit ? c.put(f, hit) : fresh(f).then(r => c.put(f, r))).catch(() => {}))); }))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('sodo-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  // Thư mục con tinh-dien chỉ là trang chuyển hướng, để trình duyệt tự tải.
  if (r.url.startsWith(new URL('tinh-dien/', self.registration.scope).href)) return;
  // Sơ đồ soạn sẵn: luôn lấy bản mới nhất trên mạng.
  if (r.url.startsWith(new URL('so-do/', self.registration.scope).href)) return;
  // Trang chính: thử mạng trước để nhận bản mới, mất mạng thì dùng bản đã lưu.
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then(res => { const c = res.clone(); caches.open(V).then(x => x.put('./', c)); return res; }).catch(() => caches.match('./')));
    return;
  }
  e.respondWith(caches.match(r, {ignoreSearch: true}).then(hit => hit || fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; })));
});
