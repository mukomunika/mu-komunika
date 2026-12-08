# ScanResi: Scan & Lacak Resi Marketplace

ScanResi adalah aplikasi web **mandiri** untuk memantau paket penjualan marketplace (Shopee, TikTok Shop, Tokopedia, Lazada) yang dikirim lewat **J&T Express** dan **Shopee Express (SPX)**.

Aplikasi ini **terpisah total** dari aplikasi lain di repositori ini. File, tampilan, login, dan database-nya berdiri sendiri, dan tidak ada satu file pun di luar folder `scan-resi/` yang dipakai atau diubah.

---

## PRD (Product Requirements Document)

### 1. Masalah
- Resi dicek satu per satu (mis. di cekresi.com), sehingga lambat untuk puluhan sampai ratusan paket per hari.
- Tidak ada bukti paket mana yang sudah diserahkan ke kurir.
- Paket **retur** kadang tidak pernah kembali ke toko (hilang, atau diduga dicuri kurir/oknum), dan tidak ada data untuk klaim.
- Resi yang sama bisa tercatat dua kali (double).

### 2. Tujuan
| # | Tujuan | Ukuran |
|---|---|---|
| G1 | Semua resi hari itu masuk dengan scan, atau tempel banyak sekaligus | ≤ 2 detik/paket; ratusan resi sekali tempel |
| G2 | Status diperbarui otomatis tanpa cek manual | Resi aktif dilacak ulang tiap 60 menit (bisa diatur) |
| G3 | Paket bermasalah langsung terlihat | Tab **Perlu Dicek** + penanda merah |
| G4 | Scan ganda selalu terdeteksi, dengan notifikasi yang berbeda | Notifikasi **DOUBLE** merah + bunyi buzzer |
| G5 | Bisa dibuka dari banyak perangkat | Mode cloud dengan sinkron realtime |

### 3. Alur status
```
[Scan Kirim] → SIAP DI-PICK UP → (kurir scan / pelacakan / manual) → DALAM PERJALANAN
                                                        ├──► DITERIMA PEMBELI
                                                        └──► PROSES RETUR → [Scan Retur] → RETUR DITERIMA TOKO
(status khusus: HILANG / KLAIM, diubah manual)
```
- Status hasil pelacakan **hanya maju**. Hanya retur yang boleh menimpa status lain.
- **Dalam Perjalanan** diberikan begitu riwayat ekspedisi menunjukkan paket sudah discan kurir (bukan sekadar "order dibuat/manifest").
- **Retur Diterima Toko** hanya lewat **Scan Retur**, sebagai bukti fisik bahwa barang sudah kembali.

### 4. Fitur
**Menu Scan Kirim** (biru) dan **Menu Scan Retur** (ungu) dibuat terpisah dan berbeda warna:
- Kolom scan besar yang selalu aktif. Bisa pakai mesin scanner USB/Bluetooth, kamera HP, atau ketik manual.
- **Tempel banyak resi** sekaligus (dipisah baris/spasi/koma), mis. hasil salin dari Seller Centre.
- Deteksi ekspedisi otomatis: `SPX…`/`ID…` → SPX; `JX/JP/JO/JD/JB/JT/JZ…` atau 12 digit → J&T.
- Panel hasil scan terakhir, riwayat scan per sesi, dan total hari ini.
- Resi retur yang tidak ada di data kirim tetap dicatat dan ditandai untuk dicek.

**Notifikasi: setiap kejadian punya warna, ikon, bunyi, dan getar sendiri**
| Kejadian | Tampilan | Bunyi | Getar |
|---|---|---|---|
| Scan kirim berhasil | Hijau ✓ | ding-ding naik | pendek |
| Retur diterima | Ungu ↩ | 3 nada naik | 2× pendek |
| **PAKET / RETUR DOUBLE** | **Merah bergaris + bergetar**, tulisan besar, plus kapan & siapa scan pertama | buzzer rendah 3× | panjang 3× |
| Retur tanpa data kirim | Oranye ? | 2 nada turun | 2× |
| Nomor tidak valid / gagal | Abu ✕ | dengung | panjang |

**Menu Pelacakan**
- Kartu ringkasan: Siap Di-Pick Up, Dalam Perjalanan, Diterima, Proses Retur, Retur Diterima, Perlu Dicek.
- Tab status, pencarian, filter ekspedisi/marketplace/tanggal, dan persentase paket diterima.
- **Lacak semua** atau lacak resi terpilih (3 paralel). **Ubah status massal**, mis. semua Siap Di-Pick Up → Dalam Perjalanan saat kurir datang.
- Detail resi: tahapan, penerima/tujuan, linimasa ekspedisi, catatan, log aktivitas, tautan cekresi.com, hapus.
- Ekspor CSV untuk rekap atau klaim.
- Pelacakan otomatis berkala. Waktu cek tersimpan per resi supaya beberapa perangkat yang terbuka tidak membuang kuota API.

**Tab "Perlu Dicek" (deteksi paket hilang)**: sebuah resi masuk tab ini bila:
- Belum di-pick up > 2 hari.
- Dalam perjalanan tanpa pergerakan > 4 hari, atau ekspedisi melaporkan hilang/rusak/gagal.
- Proses retur > 7 hari tapi belum discan di toko.
- **Ekspedisi menyatakan retur sudah sampai, tapi belum discan di toko.** Ini indikasi kuat paket hilang atau dicuri.
- Retur tanpa data kirim, atau ditandai Hilang/Klaim.

Semua batas hari di atas bisa diatur di Pengaturan.

### 5. Non-fungsional
- Tampilan responsif: menu bawah di HP, sidebar di laptop. Bisa dipasang sebagai aplikasi (PWA).
- Mode cloud tetap menyimpan scan saat offline dan mengirim ulang otomatis.
- Nomor resi unik di database, jadi scan ganda dari dua HP berbeda tetap terdeteksi.

---

## Cara pakai

### Mode lokal (langsung jalan)
Buka `index.html` lewat web server (atau hosting statis). Data tersimpan di perangkat itu saja. Cocok untuk mencoba.

### Mode cloud (multi-perangkat). Disarankan
1. Buat proyek baru di https://supabase.com, **khusus untuk ScanResi**.
2. Buka **SQL Editor**, tempel isi `schema.sql`, lalu Run.
3. Buka **Authentication → Users → Add user**. Buat akun (email + kata sandi) untuk setiap orang yang memakai aplikasi.
4. Buka **Project Settings → API**, lalu salin **Project URL** dan **anon public key** ke `config.js`.
5. Upload folder `scan-resi/` ke hosting statis (GitHub Pages, Netlify, Vercel, dll.). Buka di HP/laptop lalu login.

### Pelacakan otomatis J&T / SPX
1. Daftar di **binderbyte.com** untuk mendapat API key.
2. Pilih salah satu cara:
   - **Langsung:** isi API key di menu **Pengaturan**. API key ikut tersimpan di data aplikasi.
   - **Lewat server (lebih aman, mode cloud):**
     ```bash
     cd scan-resi
     supabase secrets set BINDERBYTE_API_KEY=xxxxxxxx
     supabase functions deploy resi-track
     ```
     lalu di **Pengaturan**, pilih *Cara terhubung: Lewat server* dan kosongkan URL.

Tanpa API key, status tetap bisa diubah manual (centang resi → Ubah status) dan dicek lewat tombol cekresi.com.

## Struktur folder
```
scan-resi/
├── index.html            halaman aplikasi
├── app.js                seluruh logika (scan, pelacakan, notifikasi, sinkron)
├── styles.css            tampilan
├── config.js             konfigurasi (mode lokal / cloud)
├── schema.sql            skema database Supabase
├── manifest.webmanifest  + sw.js + icon.svg (agar bisa dipasang sebagai aplikasi)
└── supabase/functions/resi-track/index.ts   server proxy pelacakan
```

## Batasan
- Akurasi status bergantung pada data ekspedisi dan penyedia API, dan kuota API menyesuaikan paket langganan.
- Mode cloud memuat resi 90 hari terakhir (`muatHari` di `config.js`) ditambah semua resi yang masih aktif.
