/* Konfigurasi ScanResi — aplikasi pelacakan resi marketplace (terpisah dari aplikasi lain).
   Kosongkan supabaseUrl & supabaseAnonKey  = MODE LOKAL (data hanya di perangkat ini, cocok untuk uji coba).
   Isi dengan proyek Supabase KHUSUS ScanResi = MODE CLOUD (login, data tersinkron ke semua HP/laptop).
   Cara membuat: lihat README.md bagian "Mode cloud". Anon key aman ditaruh di sini (dilindungi RLS di schema.sql). */
window.SR_CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: '',
  namaToko: 'ScanResi',      // nama yang tampil di aplikasi
  muatHari: 90,              // berapa hari data resi dimuat saat aplikasi dibuka
};
