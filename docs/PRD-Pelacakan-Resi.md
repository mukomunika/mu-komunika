# PRD — Modul Pelacakan Resi Marketplace (MU Komunika ERP)

**Versi:** 1.0 · **Tanggal:** 8 Desember 2026 · **Rilis aplikasi:** v2026120805
**Pemilik produk:** Owner MU Komunika · **Pengguna:** Owner, Admin/Supervisor, Kasir/Packer

---

## 1. Latar belakang & masalah

Toko menjual lewat marketplace (Shopee, TikTok Shop, Tokopedia, Lazada) dan mengirim memakai **J&T Express** dan **Shopee Express (SPX)**. Selama ini nomor resi dicek satu per satu (misalnya di cekresi.com). Akibatnya:

1. Butuh waktu lama untuk memantau puluhan atau ratusan paket per hari.
2. Tidak ada bukti paket mana yang sudah diserahkan ke kurir dan mana yang belum.
3. Paket **retur** sering tidak kembali ke toko. Ekspedisi mencatatnya "dikembalikan", tetapi barangnya tidak pernah diterima. Dugaan: hilang atau dicuri kurir atau oknum lain, dan tidak ada data untuk mengajukan klaim.
4. Resi yang sama bisa tercatat dua kali (double scan), sehingga hitungan pesanan kacau.

## 2. Tujuan

| # | Tujuan | Ukuran keberhasilan |
|---|--------|---------------------|
| G1 | Semua resi hari itu masuk sistem dengan sekali scan per paket, atau tempel banyak sekaligus | ≤ 2 detik per paket; 100 resi dapat ditempel sekaligus |
| G2 | Status setiap paket diperbarui otomatis tanpa cek manual | Resi aktif dilacak ulang tiap 60 menit (bisa diatur) |
| G3 | Paket bermasalah (macet, tidak di-pick up, retur tidak kembali) langsung terlihat | Tab **Perlu Dicek** + penanda merah |
| G4 | Scan ganda selalu terdeteksi dengan notifikasi yang berbeda | 100% scan ganda memunculkan notifikasi **DOUBLE** |
| G5 | Bisa dibuka dari beberapa perangkat (HP packer, laptop owner) | Data sinkron realtime lewat cloud (Supabase) |

## 3. Ruang lingkup

**Termasuk:** scan siap kirim, scan retur, deteksi ekspedisi otomatis, pelacakan otomatis J&T dan SPX, alur status, tab Perlu Dicek, notifikasi suara, getar dan visual, ubah status massal, detail dan linimasa resi, ekspor CSV, pengaturan, sinkron multi-perangkat.

**Tidak termasuk (rencana lanjutan):** tarik pesanan langsung dari API marketplace, cetak label, klaim asuransi otomatis ke ekspedisi, dan notifikasi WhatsApp ke pembeli.

## 4. Alur status

```
 [Scan Siap Kirim] ──► SIAP DI-PICK UP ──(kurir scan / pelacakan / manual)──► DALAM PERJALANAN
                                                                                   │
                                     ┌─────────────────────────────────────────────┤
                                     ▼                                             ▼
                            DITERIMA PEMBELI                                  PROSES RETUR
                                                                                   │
                                                                     [Scan Paket Retur]
                                                                                   ▼
                                                                       RETUR DITERIMA TOKO
 (Status khusus: HILANG / KLAIM, diubah manual oleh owner atau admin)
```

Aturan:

- Status dari pelacakan **hanya bisa maju** (siap → perjalanan → diterima). Hanya **retur** yang boleh menimpa status lain.
- Status **Dalam Perjalanan** diberikan saat riwayat ekspedisi sudah lebih dari sekadar "order dibuat / manifest / menunggu pick up", yaitu tanda paket sudah discan kurir.
- **Retur Diterima Toko** hanya bisa terjadi lewat **Scan Paket Retur**, karena itu bukti fisik bahwa barang sudah kembali.

## 5. Fitur & kebutuhan fungsional

### 5.1 Menu Scan Paket Siap Kirim (`#scan-kirim`)
- F1. Kolom scan besar yang selalu aktif. Mendukung mesin scanner USB/Bluetooth (mengetik lalu Enter), ketik manual, dan **kamera HP** (BarcodeDetector, dengan cadangan html5-qrcode).
- F2. **Tempel banyak resi** sekaligus, dipisah baris baru, spasi, atau koma, misalnya hasil salin dari Seller Centre.
- F3. Pilihan outlet (bila owner berada di "semua outlet"), ekspedisi (**Deteksi otomatis** / J&T / SPX / lainnya), dan marketplace. Pilihan terakhir diingat di perangkat itu.
- F4. Deteksi ekspedisi dari pola nomor: `SPX…` / `ID…` → SPX; `JX/JP/JO/JD/JB/JT/JZ…` atau 12 digit → J&T.
- F5. Resi baru langsung berstatus **Siap Di-Pick Up**.
- F6. Panel hasil scan terakhir dan riwayat sesi berisi jumlah scan, jumlah double, dan total hari ini.

### 5.2 Menu Scan Paket Retur (`#scan-retur`)
- F7. Tampilan dan kontrol sama dengan menu kirim, tetapi warnanya **ungu** supaya tidak tertukar.
- F8. Resi yang dikenal → status **Retur Diterima Toko**, dicatat siapa yang menscan dan kapan.
- F9. Resi yang tidak ada di data kirim tetap dicatat dengan penanda *retur tanpa data kirim* dan masuk tab Perlu Dicek.

### 5.3 Notifikasi (berbeda per kejadian)

| Kejadian | Warna / visual | Suara | Getar |
|---|---|---|---|
| Scan kirim berhasil | Hijau, ikon ✓ | 2 nada naik (ding-ding) | pendek |
| Retur diterima | Ungu, ikon ↩ | 3 nada naik | 2× pendek |
| **PAKET / RETUR DOUBLE** | **Merah bergaris + layar bergetar**, tulisan besar "PAKET DOUBLE!", berisi kapan dan oleh siapa scan pertama | Buzzer rendah 3× | panjang 3× |
| Retur tanpa data kirim | Oranye, ikon ? | 2 nada turun | 2× sedang |
| Nomor tidak valid / pelacakan gagal | Abu gelap, ikon ✕ | Dengung rendah | panjang |

### 5.4 Menu Pelacakan Resi (`#resi`)
- F10. Kartu KPI: Siap Di-Pick Up, Dalam Perjalanan, Diterima, Proses Retur, Retur Diterima, Perlu Dicek. Kartu bisa diklik untuk berpindah tab.
- F11. Filter: tab status, pencarian nomor atau catatan, ekspedisi, marketplace, rentang tanggal (hari ini / 7 / 30 hari / semua).
- F12. **Lacak semua di tab ini** atau lacak resi yang dipilih (3 permintaan paralel, dengan progres).
- F13. **Ubah status massal**, misalnya setelah kurir datang: pilih semua di tab Siap Di-Pick Up lalu ubah ke Dalam Perjalanan.
- F14. Detail resi: tahapan, penerima dan tujuan, linimasa ekspedisi, catatan (no. pesanan, nama pembeli), ubah ekspedisi/marketplace, log aktivitas, tautan cekresi.com, hapus (owner/admin).
- F15. Ekspor CSV seluruh kolom untuk bahan klaim atau rekap.
- F16. Pelacakan otomatis di latar belakang: setiap 5 menit sistem memeriksa resi aktif yang terakhir dicek lebih lama dari interval yang diatur. Waktu cek ikut tersinkron, jadi beberapa perangkat yang terbuka tidak melacak resi yang sama berulang kali dan kuota API lebih hemat.

### 5.5 Tab "Perlu Dicek" (deteksi paket hilang)
Sebuah resi masuk tab ini bila:
- Masih **Siap Di-Pick Up** lebih dari *N* hari (bawaan 2).
- **Dalam Perjalanan** tanpa pergerakan lebih dari *N* hari (bawaan 4), atau ekspedisi melaporkan *hilang / rusak / gagal kirim*.
- **Proses Retur** lebih dari *N* hari (bawaan 7) tetapi belum discan di toko.
- **Ekspedisi mengatakan retur sudah sampai, tetapi belum discan di toko.** Ini indikasi kuat paket hilang atau dicuri.
- Retur masuk tanpa data kirim, atau ditandai Hilang / Klaim.

### 5.6 Pengaturan (owner/admin)
Cara terhubung (langsung dengan API key, atau lewat server/Edge Function), API key, interval lacak otomatis, ekspedisi dan marketplace bawaan, serta batas hari untuk Perlu Dicek.

## 6. Kebutuhan non-fungsional
- **Multi-perangkat:** data `resi` tersimpan di tabel `records` Supabase (koleksi `resi`, berdasarkan outlet dan waktu scan) dan tersinkron realtime ke semua perangkat yang login.
- **Offline:** scan tetap tersimpan di perangkat dan dikirim ulang otomatis saat sinyal kembali.
- **Hak akses:** semua peran yang punya akses Kasir boleh scan dan melihat. Hapus resi dan pengaturan hanya untuk owner/admin.
- **Responsif:** nyaman dipakai di HP packer (kolom besar, kamera) maupun di laptop.
- **Keamanan:** pakai mode *lewat server* agar API key tidak tersimpan di data toko.

## 7. Model data (`DB.resi[]`)

| Field | Keterangan |
|---|---|
| `id`, `no` | ID internal; nomor resi (huruf besar, tanpa spasi) |
| `kurir` | `jnt` / `spx` / `lain` |
| `mp` | `shopee` / `tiktok` / `tokopedia` / `lazada` / `lain` |
| `outletId`, `userId`, `waktu` | Outlet, penscan, dan waktu scan siap kirim |
| `status` | `siap` / `jalan` / `terkirim` / `retur` / `returOk` / `hilang` |
| `jalanAt`, `terkirimAt`, `returAt`, `returOkAt`, `returBy` | Cap waktu tiap tahap |
| `cek` | Hasil pelacakan terakhir: `at`, `desc`, `lokasi`, `lastAt`, `penerima`, `tujuan`, `returSampai`, `history[]`, `err` |
| `dobel`, `tanpaKirim`, `ket`, `log[]` | Jumlah scan ganda, penanda retur tanpa data kirim, catatan, log aktivitas |

## 8. Integrasi pelacakan
- Penyedia: **Binderbyte** (`GET https://api.binderbyte.com/v1/track?api_key=…&courier=jnt|spx&awb=…`), layanan yang biasa dipakai situs cek resi.
- Mode **langsung**: dipanggil dari browser memakai API key di Pengaturan.
- Mode **lewat server** (disarankan): Edge Function `supabase/functions/resi-track`. Langkah pemasangan:
  ```bash
  supabase secrets set BINDERBYTE_API_KEY=xxxxxxxx
  supabase functions deploy resi-track
  ```
  Setelah itu, di aplikasi buka **Pelacakan Resi → Pengaturan → Cara terhubung: Lewat server**.
- Jawaban diterjemahkan ke status dengan kata kunci (delivered/diterima → Diterima, retur/return → Proses Retur, pick up/transit/sortir → Dalam Perjalanan).

## 9. Skenario penggunaan harian
1. **Pagi/siang (packer):** buka *Scan Siap Kirim* di HP, lalu scan semua paket. Semua masuk *Siap Di-Pick Up*. Bunyi double berarti paket itu sudah pernah discan.
2. **Kurir datang:** status berubah sendiri menjadi *Dalam Perjalanan* begitu kurir menscan paket. Bisa juga dipilih semua lalu diubah manual.
3. **Owner (kapan saja, dari perangkat mana pun):** pantau KPI, buka tab *Perlu Dicek*, dan ekspor CSV untuk klaim.
4. **Paket retur datang:** buka *Scan Paket Retur* lalu scan. Statusnya menjadi *Retur Diterima Toko*. Retur yang menurut ekspedisi sudah sampai tetapi tidak pernah discan akan tetap merah di *Perlu Dicek*.

## 10. Risiko & catatan
- Akurasi status bergantung pada data ekspedisi dan penyedia API. Kuota API berbayar perlu disesuaikan dengan interval lacak.
- Koleksi baru `resi` memakai tabel `records` yang sama. Bila aturan RLS di Supabase membatasi nama koleksi atau penulis baris, tambahkan izin untuk `resi`.
- Resi lebih lama dari 62 hari tidak dimuat otomatis (mengikuti `loadDays`), sehingga deteksi double hanya berlaku dalam rentang itu.
