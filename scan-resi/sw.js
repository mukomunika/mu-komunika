/* Service worker ScanResi: agar bisa dipasang sebagai aplikasi. Tanpa cache — selalu ambil versi terbaru. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request)); });
