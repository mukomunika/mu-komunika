/* Konfigurasi MU Komunika ERP.
   Kosongkan supabaseUrl/supabaseAnonKey = mode lokal (data di browser, untuk uji).
   Isi dengan data proyek Supabase (Project Settings → API) = mode cloud.
   Anon key memang aman untuk ditaruh di sini; keamanan data dijaga oleh aturan RLS di cloud/schema.sql. */
window.MU_CONFIG = {
  supabaseUrl: 'https://zwxrsmoijrkovuiqasdp.supabase.co', // proyek Supabase "mu-komunika"
  supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp3eHJzbW9panJrb3Z1aXFhc2RwIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1ODg2MTIsImV4cCI6MjExMTE2NDYxMn0.RQK1_NtGQ1T_Yry8kz_UNTOGtUKn60J4VLwXkDwMyRQ', // "anon public" key
  emailDomain: 'mu-komunika.app', // akun login dibuat sebagai <username>@<emailDomain>; samakan dengan LOGIN_EMAIL_DOMAIN di Edge Functions
  loadDays: 62,             // berapa hari data transaksi dimuat saat aplikasi dibuka
};
