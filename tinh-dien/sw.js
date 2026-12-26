// Lưu sẵn mọi tệp để app chạy khi không có mạng. Sửa app hoặc đổi giá điện thì tăng số V.
const V = 'tinhdien-v1';
const FONTS = ['latin', 'vietnamese'].flatMap(s => ['400', '500', '600', '700'].map(w => `../fonts/be-vietnam-pro-${s}-${w}-normal.woff2`));
const FILES = ['./', 'app.css', 'app.js', 'calc.js', 'data.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', '../css/fonts.css', ...FONTS];
self.addEventListener('install', e => e.waitUntil(caches.open(V)
  .then(c => Promise.all(FILES.map(f => fetch(f, {cache: 'no-store'}).then(r => { if (!r.ok) throw new Error(f); return c.put(f, r); }))))
  .then(() => self.skipWaiting())));
// Kho lưu tạm dùng chung với app sơ đồ tư duy cùng tên miền: chỉ xóa bản cũ của chính app này.
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('tinhdien-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  const kept = q => caches.open(V).then(c => c.match(q, {ignoreSearch: true}));
  if (r.mode === 'navigate') return e.respondWith(fetch(r).catch(() => kept('./')));
  e.respondWith(kept(r).then(hit => hit || fetch(r)));
});
