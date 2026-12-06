/* Service worker sederhana agar MU Komunika bisa dipasang sebagai aplikasi di komputer / HP.
   Sengaja TIDAK menyimpan cache: semua file selalu diambil langsung dari internet,
   sehingga pembaruan aplikasi (MU_VER) tetap langsung sampai ke semua perangkat. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
/* hanya halaman utama yang dilewatkan ke jaringan (tanpa cache); file lain dibiarkan browser seperti biasa */
self.addEventListener('fetch', (e) => {
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request));
});
