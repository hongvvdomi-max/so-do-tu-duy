// App đã chuyển sang /tinh-dien/. Tệp này chỉ để gỡ bản offline cũ khỏi máy người dùng.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.delete('tinhdien-v1').then(() => self.registration.unregister())));
