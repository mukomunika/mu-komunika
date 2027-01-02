/* MU Komunika ERP — inti: data, utilitas, auth, UI helper */
'use strict';
const App = (window.App = { views: {}, nav: [], onLeave: [] });
const DB_KEY = 'muerp_v1';

/* ---------- utilitas ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const rp = (n) => (n < 0 ? '-Rp' : 'Rp') + Math.abs(Math.round(n || 0)).toLocaleString('id-ID');
const fmtNum = (n) => Math.round(n || 0).toLocaleString('id-ID');
const num = (s) => { const v = Number(String(s ?? '').replace(/[^\d-]/g, '')); return isNaN(v) ? 0 : v; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const dstr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const tstr = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const fmtTgl = (iso) => { const d = new Date(iso); return `${pad(d.getDate())} ${BULAN[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`; };
const fmtTglJam = (iso) => { const d = new Date(iso); return `${fmtTgl(iso)} ${tstr(d)}`; };
const dayStart = (s) => new Date(s + 'T00:00:00').getTime();
const dayEnd = (s) => new Date(s + 'T23:59:59.999').getTime();
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return dstr(d); };
const maskNo = (s) => { s = String(s || ''); return s.length <= 6 ? s : s.slice(0, 4) + ' •••• ' + s.slice(-3); };
const fmtToken = (s) => String(s || '').replace(/\s/g, '').replace(/(.{4})(?=.)/g, '$1-');
const waNo = (hp) => { let s = String(hp || '').replace(/\D/g, ''); if (s.startsWith('0')) s = '62' + s.slice(1); if (s.startsWith('8')) s = '62' + s; return s; };
const sum = (arr, f) => arr.reduce((a, x) => a + (f ? f(x) : x), 0);
const groupBy = (arr, f) => arr.reduce((m, x) => { const k = f(x); (m[k] = m[k] || []).push(x); return m; }, {});

/* ---------- lingkungan ---------- */
/* Halaman Claude (artifact): window.claude.use tersedia, frame dibatasi (tanpa print/kamera/GPS/dialog bawaan) */
App.ARTIFACT = !!(window.claude && typeof window.claude.use === 'function');
const memStore = {};
const safeStore = (kind) => ({
  get: (k) => { try { return window[kind].getItem(k); } catch (e) { return memStore[kind + k] ?? null; } },
  set: (k, v) => { try { window[kind].setItem(k, v); } catch (e) { memStore[kind + k] = String(v); } },
  del: (k) => { try { window[kind].removeItem(k); } catch (e) { delete memStore[kind + k]; } },
  clear: () => { try { window[kind].clear(); } catch (e) {} Object.keys(memStore).filter((k) => k.startsWith(kind)).forEach((k) => delete memStore[k]); },
});
App.ls = safeStore('localStorage');
App.ss = safeStore('sessionStorage');
App.route = () => (location.hash.replace(/^#\/?/, '') || 'dashboard').split('?')[0];
App.go = (r) => { location.hash = '#' + r; };

/* ---------- konstanta bisnis ---------- */
const KATEGORI = [
  { id: 'admin', nama: 'Admin BRILink', warna: '#1F3A5F' },
  { id: 'sp', nama: 'Cuan SP', warna: '#E8B04B' },
  { id: 'acc', nama: 'ACC', warna: '#2F80C0' },
  { id: 'rokok', nama: 'Rokok', warna: '#7A1F2B' },
  { id: 'keteng', nama: 'Rokok Keteng', warna: '#A8553A' },
  { id: 'perdana', nama: 'Kartu Perdana', warna: '#D96C8A' },
  { id: 'voucher', nama: 'Voucher Fisik', warna: '#7C5CBF' },
  { id: 'service', nama: 'Service', warna: '#1E8A4C' },
];
const katNama = (id) => (KATEGORI.find((k) => k.id === id) || { nama: id }).nama;
const katWarna = (id) => (KATEGORI.find((k) => k.id === id) || { warna: '#999' }).warna;
/* kategori barang = semua kategori kecuali layanan (admin & SP); kategori custom disimpan di settings.katCustom */
const KAT_LAYANAN = ['admin', 'sp'];
App.katBarang = () => KATEGORI.filter((k) => !KAT_LAYANAN.includes(k.id));
App.syncKategori = () => {
  ((DB && DB.settings && DB.settings.katCustom) || []).forEach((k) => {
    const x = KATEGORI.find((y) => y.id === k.id);
    if (x) Object.assign(x, k); else KATEGORI.push({ ...k, custom: true });
  });
};
/* migrasi data lama: koleksi baru & kategori custom (aman dipanggil berulang) */
App.migrate = () => {
  if (!DB) return;
  ['beban', 'supplier', 'pembelian', 'mutasiStok', 'pengeluaran', 'mutasiSaldo', 'serviceTiket'].forEach((c) => { if (!Array.isArray(DB[c])) DB[c] = []; });
  DB.settings = DB.settings || {};
  if (!Array.isArray(DB.settings.katCustom)) DB.settings.katCustom = [];
  /* tampilan v3: semua pengguna pindah ke tema Hijau Sage sekali */
  if (!DB.settings.uiV3) { DB.settings.uiV3 = 1; (DB.users || []).forEach((u) => (u.theme = 'sage')); }
  if (!DB.settings.bebanKosong) { DB.settings.bebanKosong = 1; DB.beban = []; }
  /* service: laba kotor dibagi dua (50% teknisi, 50% net profit toko) */
  if (!DB.settings.svBagi) { DB.settings.svBagi = 1; DB.transaksi.forEach((t) => { if (t.menu === 'service' && t.bagiTeknisi === undefined) { const k = t.laba || 0, b = k > 0 ? Math.round(k / 2) : 0; t.labaKotor = k; t.bagiTeknisi = b; t.laba = k - b; } }); }
  /* alamat Cipondoh: Bandung */
  if (!DB.settings.alamatV2) { DB.settings.alamatV2 = 1; const o = DB.outlets.find((x) => x.id === 'cpd'); if (o && /tangerang/i.test(o.alamat || '')) o.alamat = 'Cipondoh RT06/RW06, Bandung'; if (o && !o.hp) o.hp = '081212151533'; }
  /* outlet baru: Kasyaf Komunika 23 (Cimekar, Bandung) — pembukuan & akun terpisah dari MU Komunika */
  if (!DB.settings.kasyafV1) { DB.settings.kasyafV1 = 1; if (!DB.outlets.some((o) => o.id === 'ksf')) DB.outlets.push({ id: 'ksf', nama: 'Kasyaf Komunika 23', alamat: 'Cimekar, Bandung', hp: '', usaha: 'kasyaf', logo: 'assets/logo-kasyaf.jpg', lat: null, lng: null, radius: 100, jamMasuk: '08:00', toleransi: 10 }); DB.barang.forEach((b) => { b.stok = b.stok || {}; if (b.stok.ksf === undefined) b.stok.ksf = 0; }); }
  /* outlet baru: Athallah Komunika — pembukuan & akun terpisah (seperti Kasyaf). Hanya owner utama yang membuatnya. */
  { const u = App.user && App.user();
    if (!DB.settings.athallahV1 && u && u.role === 'owner' && !u.usahaAkses) {
      DB.settings.athallahV1 = 1;
      if (!DB.outlets.some((o) => o.id === 'ath')) DB.outlets.push({ id: 'ath', nama: 'Athallah Komunika', alamat: '', hp: '', usaha: 'athallah', logo: 'assets/logo-athallah.jpg', lat: null, lng: null, radius: 100, jamMasuk: '08:00', toleransi: 10 });
      App.save();
    } }
  /* tema merah maroon diganti tema Hitam Putih (id 'mu') */
  (DB.users || []).forEach((u) => { if (u.theme === 'maroon') u.theme = 'mu'; if (u.theme === 'pink') u.theme = 'orange'; });
  App.syncKategori();
  if (!(App.cloud && App.cloud.on) && !App.ARTIFACT) App.kunciHarga(DB.outlets);
};

const MENU = [
  { id: 'transfer', nama: 'Transfer Bank', ic: '🏦', kat: 'admin', tipe: 'bank' },
  { id: 'tarik', nama: 'Tarik Tunai', ic: '💵', kat: 'admin', tipe: 'bank' },
  { id: 'setor', nama: 'Setor Tunai', ic: '📥', kat: 'admin', tipe: 'bank', hidden: true },
  { id: 'ewallet', nama: 'Top Up E-Wallet', ic: '📱', kat: 'admin', tipe: 'ewallet' },
  { id: 'gestun', nama: 'Gesek Tunai', ic: '💳', kat: 'admin', tipe: 'bank' },
  { id: 'pulsa', nama: 'Pulsa', ic: '📶', kat: 'sp', tipe: 'sp', jenis: 'Pulsa' },
  { id: 'paket', nama: 'Paket Data', ic: '🌐', kat: 'sp', tipe: 'sp', jenis: 'Paket' },
  { id: 'token', nama: 'Token PLN', ic: '⚡', kat: 'sp', tipe: 'sp', jenis: 'Token' },
  { id: 'tagihan', nama: 'Bayar Tagihan', ic: '🧾', kat: 'sp', tipe: 'sp', jenis: 'Tagihan' },
  { id: 'voucher', nama: 'Voucher Game', ic: '🎮', kat: 'sp', tipe: 'sp', jenis: 'Voucher' },
  { id: 'vfisik', nama: 'Voucher', ic: '🎫', kat: 'voucher', tipe: 'vfisik' },
  { id: 'barang', nama: 'Jual Barang', ic: '🛒', kat: 'barang', tipe: 'barang' },
  { id: 'service', nama: 'Service HP', ic: '🔧', kat: 'service', tipe: 'service' },
];
const menuById = (id) => MENU.find((m) => m.id === id) || { nama: id, ic: '•' };
const MENU_AKTIF = () => MENU.filter((m) => !m.hidden);
const ITEM_MENU = ['barang', 'vfisik']; /* transaksi berbasis keranjang barang */

const BANKS = ['BRI', 'BCA', 'Mandiri', 'BNI', 'BSI', 'BTN', 'CIMB Niaga', 'Permata', 'Danamon', 'SeaBank', 'Allo Bank', 'Bank Jago', 'BTPN/Jenius', 'Bank DKI', 'BJB', 'Lainnya'];
const EWALLETS = ['DANA', 'GoPay', 'OVO', 'ShopeePay', 'LinkAja', 'Lainnya'];

/* ---------- database (localStorage; siap diganti cloud) ---------- */
let DB = null;
let saveTimer = null;
App.db = () => DB;
App.save = () => {
  if (App.cloud && App.cloud.on) return App.cloud.queue();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(DB_KEY, JSON.stringify(DB)); }
    catch (e) { toast('Penyimpanan penuh. Ekspor backup lalu hapus data lama.', 'bad'); }
  }, 150);
};
App.load = () => {
  const raw = App.ls.get(DB_KEY);
  DB = raw ? JSON.parse(raw) : App.seed();
  if (!raw) { DB.settings.dibuat = new Date().toISOString(); App.ls.set(DB_KEY, JSON.stringify(DB)); }
  /* minta browser menyimpan data secara permanen (tidak ikut dibersihkan otomatis) */
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().then((ok) => (App.storagePersist = ok)); } catch (e) {}
  App.migrate();
  return DB;
};
/* backup: unduh file JSON + catat waktu backup terakhir */
/* Simpan backup sebagai file di perangkat yang sedang dipakai. Chrome / Edge di PC: pilih sendiri folder & nama
   filenya; HP dan browser lain: file masuk ke folder Download. Owner mode online: SEMUA data diambil dari server;
   selain owner hanya data yang sedang dimuat aplikasi. */
App.unduhBackup = async (onInfo = () => {}) => {
  const d = new Date(), nama = `Backup-MU-Komunika-${dstr()}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  let fh = null;
  if (window.showSaveFilePicker && !App.ARTIFACT) {
    try { fh = await window.showSaveFilePicker({ suggestedName: nama, types: [{ description: 'File backup MU Komunika', accept: { 'application/json': ['.json'] } }] }); }
    catch (e) { if (e.name === 'AbortError') return false; } /* pemilih folder tidak bisa dipakai → unduh biasa */
  }
  try {
    onInfo('Mengambil data…');
    const isi = App.cloud && App.cloud.on && App.cloud.semuaData && App.user().role === 'owner' ? await App.cloud.semuaData((n) => onInfo(`Mengambil data… ${fmtNum(n)} baris`)) : DB;
    const teks = JSON.stringify({ ...isi, backup: { waktu: d.toISOString(), oleh: App.user()?.nama || '' } });
    onInfo('Menyimpan file…');
    if (fh) { const w = await fh.createWritable(); await w.write(teks); await w.close(); }
    else if ((await App.download(nama, teks, 'application/json')) === false) return false;
    DB.settings.lastBackup = new Date().toISOString(); App.log('backup data', nama); App.save();
    const hasil = { nama: fh ? fh.name : nama, ukuran: new Blob([teks]).size, transaksi: isi.transaksi.length, barang: isi.barang.length, pilih: !!fh };
    return hasil;
  } catch (e) { console.warn('backup gagal', e); toast('Backup gagal: ' + (e.message || e) + '. Coba lagi.', 'bad'); return false; }
};
/* pulihkan dari file backup (dipakai di Pengaturan & halaman login) */
App.pulihkanBackup = (file) => new Promise((res) => { const r = new FileReader(); r.onload = async () => { try { const d = JSON.parse(r.result); if (!d.users || !d.transaksi) throw new Error('format'); if (!(await App.ask(`Ganti data di browser ini dengan isi backup (${d.users.length} pengguna, ${d.transaksi.length} transaksi)?`, { ok: 'Pulihkan', danger: true }))) return res(false); App.ls.set(DB_KEY, JSON.stringify(d)); location.reload(); } catch (e) { toast('File backup tidak valid', 'bad'); res(false); } }; r.readAsText(file); });
App.log = (aksi, detail) => {
  DB.log.unshift({ id: uid(), t: new Date().toISOString(), userId: App.user()?.id, aksi, detail });
  if (DB.log.length > 3000) DB.log.length = 3000;
};

/* ---------- kelompok aset: bank (biru), e-wallet (hijau), server pulsa (oranye) ---------- */
const LUAR = '_luar'; /* uang dari / ke luar toko (modal owner, prive) — tidak dihitung di saldo */
const GRUP_ASET = {
  cash: { nama: 'Kas Laci', warna: '#475569', ic: '💵' },
  bank: { nama: 'Rekening Bank', warna: '#2563EB', ic: '🏦' },
  ewallet: { nama: 'E-Wallet', warna: '#16A34A', ic: '📱' },
  server: { nama: 'Server Pulsa', warna: '#EA8A0C', ic: '🖧' },
};
App.grupKanal = (k) => { const t = (k && k.tipe) || ''; return t === 'cash' ? 'cash' : t === 'ewallet' ? 'ewallet' : t === 'server' ? 'server' : 'bank'; };
App.warnaKanal = (k) => GRUP_ASET[App.grupKanal(k)].warna;
/* label kanal + saldo, untuk dropdown di setiap menu yang butuh bank / e-wallet / server */
App.kanalLabel = (k, saldo) => (saldo && k.id !== LUAR ? `${k.nama} · ${rp(saldo[k.id] || 0)}` : k.nama);
App.kanalOpts = (list, val, saldo, ph) => (ph ? `<option value="">${esc(ph)}</option>` : '') + list.map((k) => `<option value="${esc(k.id)}" ${k.id === val ? 'selected' : ''}>${esc(App.kanalLabel(k, saldo))}</option>`).join('');

/* ---------- auth & hak akses ---------- */
App.user = () => DB && DB.users.find((u) => u.id === App.ss.get('mu_uid'));
const ROLE_NAMA = { owner: 'Owner', admin: 'Admin / Supervisor', kasir: 'Kasir' };
const PERMS = {
  owner: ['*'],
  admin: ['dashboard', 'pos', 'kas', 'kas.approve', 'absensi', 'absensi.kelola', 'gaji.lihat', 'stok', 'stok.kelola', 'pelanggan', 'pelanggan.full', 'laporan', 'ai', 'trx.edit', 'pengaturan.tema'],
  kasir: ['dashboard.kasir', 'pos', 'kas', 'absensi', 'gaji.sendiri', 'stok', 'pelanggan', 'ai', 'pengaturan.tema'],
};
App.can = (p) => { const u = App.user(); if (!u) return false; const ps = PERMS[u.role] || []; return ps.includes('*') || ps.includes(p) || (p === 'stok.kelola' && u.aksesStok === true); };
/* pengelola penuh (owner / admin): data yang dipakai bersama semua toko — kategori, produk SP, akun aset, hapus barang.
   Kasir dengan izin tambahan aksesStok hanya mengelola stok barang di outletnya. */
App.kelolaPenuh = () => { const u = App.user(); return !!u && (PERMS[u.role] || []).some((x) => x === '*' || x === 'stok.kelola'); };
/* outlet aktif: owner bisa pilih "all" */
App.outletId = () => { const u = App.user(); if (!u) return null; if (u.role === 'owner') { const o = App.ss.get('mu_outlet') || 'all'; return u.usahaAkses && o !== 'all' && App.usahaOf(o) !== u.usahaAkses ? 'all' : o; } return u.outletId; };
/* ===== Usaha / pembukuan terpisah: MU Komunika, Kasyaf Komunika 23 & Athallah Komunika =====
   Aplikasi & katalog barang sama, tetapi akun (bank, e-wallet, server) dan laporan "semua outlet" per usaha. */
App.USAHA = {
  mu: { nama: 'MU Komunika', logo: 'assets/logo.jpg' },
  kasyaf: { nama: 'Kasyaf Komunika 23', logo: 'assets/logo-kasyaf.jpg' },
  athallah: { nama: 'Athallah Komunika', logo: 'assets/logo-athallah.jpg' },
};
/* pembukuan yang tidak dikenal (mis. outlet baru dengan nama usaha lain) tidak boleh membuat aplikasi gagal dibuka */
App.usahaInfo = (z) => App.USAHA[z] || { nama: (DB && (DB.outlets.find((o) => o.usaha === z) || {}).nama) || 'Komunika', logo: 'assets/logo.jpg' };
App.usahaOf = (oid) => { const o = DB.outlets.find((x) => x.id === oid); return (o && o.usaha) || 'mu'; };
App.usaha = () => {
  const u = App.user();
  if (u && u.role !== 'owner') return App.usahaOf(u.outletId);
  /* owner yang dikunci ke satu pembukuan (mis. owner Kasyaf Komunika 23) */
  if (u && u.usahaAkses && App.USAHA[u.usahaAkses]) return u.usahaAkses;
  const o = App.ss.get('mu_outlet');
  if (o && o !== 'all') return App.usahaOf(o);
  const z = App.ss.get('mu_usaha');
  return z && App.USAHA[z] ? z : 'mu';
};
App.outletsOf = (o) => (!o || o === 'all' ? DB.outlets.filter((x) => (x.usaha || 'mu') === App.usaha()) : DB.outlets.filter((x) => x.id === o));
App.inScope = (oid, o) => (!o || o === 'all' ? App.usahaOf(oid) === App.usaha() : oid === o);
App.kanalAktif = () => DB.kanal.filter((k) => k.tipe === 'cash' || (k.usaha || 'mu') === App.usaha());
App.logoOf = (oid) => { try { const o = oid && oid !== 'all' && DB && DB.outlets ? DB.outlets.find((x) => x.id === oid) : null; return (o && o.logo) || App.usahaInfo(o ? o.usaha || 'mu' : App.usaha()).logo; } catch (e) { return 'assets/logo.jpg'; } };
App.outlets = () => DB.outlets;
/* outlet & karyawan yang boleh diatur pengguna ini (owner terkunci hanya pembukuannya sendiri) */
App.outletsBoleh = () => { const u = App.user(); return u && u.usahaAkses ? DB.outlets.filter((o) => (o.usaha || 'mu') === u.usahaAkses) : DB.outlets; };
App.usersTerlihat = () => { const u = App.user(); return u && u.usahaAkses ? DB.users.filter((x) => App.usahaOf(x.outletId) === u.usahaAkses) : DB.users; };
App.outletName = (id) => (id === 'all' ? 'Semua Outlet ' + App.usahaInfo(App.usaha()).nama : (DB.outlets.find((o) => o.id === id) || {}).nama || '-');
App.inOutlet = (oid) => { const cur = App.outletId(); return App.inScope(oid, cur); };
App.userName = (id) => (DB.users.find((u) => u.id === id) || {}).nama || '-';
App.kanal = (id) => DB.kanal.find((k) => k.id === id) || { id, nama: id === LUAR ? 'Luar toko (modal / prive owner)' : id };
App.kanalNama = (id) => App.kanal(id).nama;

/* ---------- tarif admin ---------- */
App.adminFee = (nominal) => {
  const t = DB.tarif;
  if (!nominal || nominal <= 0) return 0;
  for (const r of t.rows) if (nominal >= r.min && nominal <= r.max) return r.fee;
  const last = t.rows[t.rows.length - 1];
  if (nominal > last.max) { const steps = Math.ceil((nominal - last.max) / t.stepNominal); return last.fee + steps * t.stepFee; }
  return t.rows[0].fee;
};
App.feeOptions = (nominal) => {
  const base = App.adminFee(nominal);
  const set = new Set([base]);
  DB.tarif.rows.forEach((r) => set.add(r.fee));
  return Array.from(set).sort((a, b) => a - b);
};

/* ---------- biaya admin dari aplikasi server pulsa ----------
   k.biaya = { ew: { DANA: 1000, GoPay: 1500, ... }, ewDefault: 0, sp: 0 }
   ew  = potongan per top up e-wallet lewat server (per penyedia)
   sp  = potongan tambahan per transaksi pulsa/PPOB lewat server
   Biaya ini otomatis mengurangi laba transaksi. */
App.SERVER_FEE_EW = ['DANA', 'GoPay', 'OVO', 'ShopeePay', 'LinkAja'];
App.serverBiaya = (srv) => { const b = (srv && srv.biaya) || {}; return { ew: b.ew || {}, ewDefault: b.ewDefault || 0, sp: b.sp || 0 }; };
App.serverFee = (srvId, { jenis = 'ew', penyedia = '' } = {}) => {
  const srv = DB.kanal.find((k) => k.id === srvId && k.tipe === 'server');
  if (!srv) return 0;
  const b = App.serverBiaya(srv);
  if (jenis === 'sp') return b.sp;
  const key = Object.keys(b.ew).find((k) => k.toLowerCase() === String(penyedia).toLowerCase());
  return key != null && b.ew[key] !== '' ? +b.ew[key] || 0 : b.ewDefault;
};

/* ---------- arus saldo per kanal ---------- */
/* flows: [{kanal, amt}] positif = saldo bertambah */
App.flowsOf = (t) => {
  const f = [];
  const add = (k, a) => { if (k && a && k !== LUAR) f.push({ kanal: k, amt: a }); };
  const m = t.menu;
  const bb = t.biayaBank || 0; /* potongan admin bank / e-wallet (memotong saldo & laba) */
  if (m === 'transfer' || m === 'setor' || m === 'ewallet') {
    /* pembayaran admin: tunai (default) atau split bill (sebagian tunai, sebagian QRIS) */
    if (t.adminVia === 'split') { add(t.kanalMasuk || 'cash', t.nominal + (t.adminCash || 0)); add(t.adminQrisKanal || 'qris', t.adminQris || 0); }
    else add(t.kanalMasuk || 'cash', t.nominal + t.admin);
    add(t.kanalKeluar, -(t.nominal + (t.biayaServer || 0) + bb));
  } else if (m === 'tarik') {
    const out = t.kanalKeluar || 'cash';
    const via = t.adminVia || 'cash';
    if (via === 'lebihan') { add(t.kanalMasuk, t.nominal + t.admin); add(out, -t.nominal); }
    else if (via === 'potong') { add(t.kanalMasuk, t.nominal); add(out, -(t.nominal - t.admin)); }
    else if (via === 'split') { add(t.kanalMasuk, t.nominal); add(out, -t.nominal + (t.adminCash || 0)); add(t.adminQrisKanal || 'qris', t.adminQris || 0); }
    else { add(t.kanalMasuk, t.nominal); add(out, -t.nominal + t.admin); }
    add(t.kanalMasuk, -bb);
  }
  else if (m === 'gestun') { add(t.kanalMasuk, t.nominal - bb); add(t.kanalKeluar || 'cash', -(t.nominal - t.admin)); }
  else if (['pulsa', 'paket', 'token', 'tagihan', 'voucher'].includes(m)) { add(t.kanalMasuk || 'cash', t.total); add(t.serverId, -t.modal); }
  else {
    /* kasir POS: bayar split (sebagian tunai, sebagian QRIS) */
    if (t.splitQris && t.splitQris.amt) { add(t.kanalMasuk || 'cash', t.total - t.splitQris.amt); add(t.splitQris.kanal, t.splitQris.amt); }
    else add(t.kanalMasuk || 'cash', t.total - (t.dp || 0)); /* DP servis sudah masuk saat tiket dibuat */
    /* voucher blank custom: paket data diisi dari saldo server pulsa */
    (t.items || []).forEach((i) => { if (i.serverId && i.paketModal) add(i.serverId, -i.paketModal * i.qty); });
  }
  return f;
};
App.flowsAll = (outletId, from, to) => {
  const f = [];
  const inR = (iso) => { const x = new Date(iso).getTime(); return x >= from && x <= to; };
  DB.transaksi.forEach((t) => { if (t.outletId === outletId && t.status !== 'batal' && inR(t.waktu)) App.flowsOf(t).forEach((x) => f.push(x)); });
  DB.pengeluaran.forEach((p) => { if (p.outletId === outletId && inR(p.waktu)) f.push({ kanal: p.kanal || 'cash', amt: -p.nominal }); });
  DB.mutasiSaldo.forEach((m) => { if (m.outletId === outletId && inR(m.waktu)) { if (m.dari !== LUAR) f.push({ kanal: m.dari, amt: -m.nominal - (m.biaya || 0) }); if (m.ke !== LUAR) f.push({ kanal: m.ke, amt: m.nominal }); } });
  return f;
};
/* saldo saat ini per kanal untuk outlet: dari shift terbuka atau shift terakhir */
App.saldoNow = (outletId) => {
  const sh = DB.shifts.filter((s) => s.outletId === outletId).sort((a, b) => b.buka.localeCompare(a.buka))[0];
  const res = {};
  DB.kanal.forEach((k) => (res[k.id] = 0));
  if (!sh) return { saldo: res, shift: null };
  if (sh.status === 'open') {
    Object.assign(res, sh.saldoAwal);
    App.flowsAll(outletId, new Date(sh.buka).getTime(), Date.now()).forEach((x) => (res[x.kanal] = (res[x.kanal] || 0) + x.amt));
  } else {
    Object.assign(res, sh.saldoFisik || {});
    App.flowsAll(outletId, new Date(sh.tutup).getTime() + 1, Date.now()).forEach((x) => (res[x.kanal] = (res[x.kanal] || 0) + x.amt));
  }
  return { saldo: res, shift: sh };
};
App.openShift = (outletId, kasirId) => DB.shifts.find((s) => s.outletId === outletId && s.status === 'open' && (!kasirId || s.kasirId === kasirId));

/* ---------- query transaksi ---------- */
App.trxIn = (from, to, outletId = App.outletId()) =>
  DB.transaksi.filter((t) => t.status !== 'batal' && App.inScope(t.outletId, outletId) && t.waktu >= from && t.waktu <= to);
App.isoRange = (d1, d2) => [new Date(dayStart(d1)).toISOString(), new Date(dayEnd(d2)).toISOString()];
/* baris laba per kategori (transaksi barang bisa campuran kategori) */
App.lines = (t) => {
  if (ITEM_MENU.includes(t.menu)) return (t.items || []).map((i) => ({ kat: i.kat, menu: 'barang', omzet: i.harga * i.qty - (i.diskon || 0), laba: (i.harga - i.modal) * i.qty - (i.diskon || 0), qty: i.qty, nama: i.nama, modal: i.modal, ppob: i.ppob }));
  return [{ kat: t.kat, menu: t.menu, omzet: t.total, laba: t.laba, qty: 1 }];
};

/* ---------- stok: status, FIFO, rokok keteng ---------- */
/* status stok: 'habis' (0 → merah) · 'restock' (≤ minimum → oranye) · 'aman' */
App.stokStatus = (b, o) => { const st = (b.stok || {})[o] || 0; return st <= 0 ? 'habis' : st <= (b.min || 0) ? 'restock' : 'aman'; };
App.stokBadge = (b, o, withQty = false) => {
  const st = (b.stok || {})[o] || 0, s = App.stokStatus(b, o);
  return s === 'habis' ? '<span class="badge st-habis">HABIS</span>' : s === 'restock' ? `<span class="badge st-restock">${withQty ? 'Sisa ' + st + ' · ' : ''}RESTOCK</span>` : `<span class="badge good">${withQty ? st + ' · ' : ''}Aman</span>`;
};
/* HARGA PER TOKO — b.harga[outlet] = { modal, jual, t, m0 }
   jual  : harga jual di toko itu. TETAP sampai ada orang yang mengubahnya (Edit produk / Tambah stok); tidak ikut
           berubah karena stok lama habis, transaksi dibatalkan, atau harga diubah di toko lain.
   modal : modal dasar; modal yang dihitung tetap FIFO dari stok masuk (pembelian / restock) sesudah m0.
   t     : waktu harga terakhir ditetapkan (dipakai saat menggabungkan perubahan dari beberapa HP). */
App.hargaRec = (b, o) => (b.harga && b.harga[o]) || null;
App.fifoLayers = (b, o) => {
  const st = Math.max(0, (b.stok || {})[o] || 0);
  const H = App.hargaRec(b, o);
  const t0 = H ? H.m0 || '' : b.hargaT || '';
  const ins = DB.mutasiStok.filter((m) => m.barangId === b.id && m.outletId === o && m.qty > 0 && m.modal != null && m.waktu > t0).sort((x, y) => x.waktu.localeCompare(y.waktu));
  let rem = st;
  const L = [];
  for (let i = ins.length - 1; i >= 0 && rem > 0; i--) { const q = Math.min(rem, ins[i].qty); L.unshift({ qty: q, modal: +ins[i].modal || 0, jual: ins[i].jual != null ? +ins[i].jual : b.hargaJual, waktu: ins[i].waktu, ref: ins[i].ref }); rem -= q; }
  if (rem > 0) L.unshift({ qty: rem, modal: H ? H.modal : b.hargaBeli, jual: H ? H.jual : b.hargaJual, base: true });
  return { layers: L, last: ins[ins.length - 1] };
};
/* harga yang dipakai Kasir di toko o: modal = lapisan FIFO tertua, jual = harga tetap toko itu */
App.hargaAktif = (b, o) => {
  if (!o || o === 'all') return { modal: b.hargaBeli, jual: b.hargaJual, lapis: 0 };
  const H = App.hargaRec(b, o);
  const { layers, last } = App.fifoLayers(b, o);
  const a = layers[0] || (last ? { modal: +last.modal || 0, jual: last.jual != null ? +last.jual : b.hargaJual } : { modal: H ? H.modal : b.hargaBeli, jual: b.hargaJual });
  return { modal: a.modal, jual: H ? H.jual : a.jual, lapis: new Set(layers.map((l) => l.modal)).size };
};
/* toko yang dipengaruhi saat mengedit barang: toko yang sedang dipilih, atau semua toko satu pembukuan */
App.tokoEdit = (b) => App.outletsOf(App.outletId()).map((o) => o.id).filter((o) => App.outletId() !== 'all' || App.diOutlet(b, o));
/* harga yang tampil untuk diedit: harga aktif di toko yang dipilih (atau toko pertama yang masih ada stoknya) */
App.hargaEdit = (b) => {
  const ls = App.tokoEdit(b), o = ls.find((x) => ((b.stok || {})[x] || 0) > 0) || ls[0];
  return o ? App.hargaAktif(b, o) : { modal: b.hargaBeli, jual: b.hargaJual };
};
/* tanda waktu harga baru selalu sesudah harga sebelumnya, walau jam HP terlambat */
const sesudah = (t, lama) => (lama && lama >= t ? new Date(new Date(lama).getTime() + 1).toISOString() : t);
/* harga jual baru di satu toko (modal FIFO tidak diubah) */
App.setJual = (b, o, jual) => {
  const H = App.hargaRec(b, o), ha = App.hargaAktif(b, o);
  if (H && H.jual === jual) return false;
  b.harga = { ...(b.harga || {}), [o]: { modal: H ? H.modal : b.hargaBeli, jual, m0: H ? H.m0 || '' : b.hargaT || '', t: sesudah(new Date().toISOString(), H && H.t) } };
  return ha.jual !== jual;
};
/* ubah harga manual di toko-toko yang disebut saja (toko lain tidak ikut berubah) */
App.setHarga = (b, beli, jual, outs) => {
  let beda = false;
  outs.forEach((o) => {
    const ha = App.hargaAktif(b, o);
    if (ha.modal !== beli) {
      const H = App.hargaRec(b, o);
      let m0 = sesudah(new Date().toISOString(), H && H.t);
      DB.mutasiStok.forEach((m) => { if (m.barangId === b.id && m.outletId === o) m0 = sesudah(m0, m.waktu); });
      b.harga = { ...(b.harga || {}), [o]: { modal: beli, jual, m0, t: m0 } };
      beda = true;
    } else if (App.setJual(b, o, jual)) beda = true;
  });
  return beda;
};
/* kunci harga yang sekarang berlaku untuk barang yang belum punya harga per toko (data lama) */
App.kunciHarga = (outs) => {
  let n = 0;
  DB.barang.forEach((b) => outs.forEach((o) => {
    if (!App.diOutlet(b, o.id)) return;
    const H = App.hargaRec(b, o.id);
    /* diedit dari aplikasi versi lama sesudah harga dikunci → pakai harga editan itu */
    if (H && !(b.hargaT && b.hargaT > H.t)) return;
    const rec = H ? { modal: b.hargaBeli, jual: b.hargaJual, m0: b.hargaT, t: b.hargaT } : { modal: b.hargaBeli, jual: App.hargaAktif(b, o.id).jual, m0: b.hargaT || '', t: b.hargaT || '2026-01-01T00:00:00.000Z' };
    b.harga = { ...(b.harga || {}), [o.id]: rec }; n++;
  }));
  return n;
};

/* BARANG PER TOKO — satu data barang bisa dipakai beberapa toko. Nama / kategori yang diubah di satu toko
   tidak boleh mengubah toko lain: barang dipisah dulu menjadi data milik toko itu sendiri (stok & modal ikut pindah). */
App.dipakaiLain = (b, o) => DB.outlets.some((x) => x.id !== o && App.diOutlet(b, x.id));
App.ketengDari = (b, o) => { const ls = DB.barang.filter((x) => x.induk === b.id); return o && o !== 'all' ? ls.find((x) => App.diOutlet(x, o)) : ls[0]; };
App.pisahBarang = (b, o) => {
  if (!App.dipakaiLain(b, o)) return b;
  const ket = App.ketengDari(b, o), ha = App.hargaAktif(b, o), { layers } = App.fifoLayers(b, o), q = (b.stok || {})[o] || 0;
  const { stok, harga, hargaT, ...sisa } = b;
  const nb = { ...JSON.parse(JSON.stringify(sisa)), id: uid(), outlets: [o], hargaBeli: ha.modal, hargaJual: ha.jual, stok: { [o]: q }, harga: { [o]: { modal: ha.modal, jual: ha.jual, m0: '', t: new Date().toISOString() } } };
  const now = Date.now(), by = App.user()?.id;
  const mut = (id, qty, i, x) => DB.mutasiStok.push({ id: uid(), barangId: id, outletId: o, qty, ...x, sumber: 'pisah data toko', ket: 'Nama barang khusus ' + App.outletName(o), waktu: new Date(now + i).toISOString(), userId: by });
  if (q) mut(b.id, -q, 0);
  if (q > 0) layers.forEach((l, i) => mut(nb.id, l.qty, i + 1, { modal: l.modal })); else if (q < 0) mut(nb.id, q, 1);
  b.outlets = (Array.isArray(b.outlets) ? b.outlets : DB.outlets.map((x) => x.id)).filter((x) => x !== o);
  b.stok[o] = 0;
  DB.barang.push(nb);
  if (ket) { const nk = App.pisahBarang(ket, o); nk.induk = nb.id; }
  return nb;
};
/* hapus barang dari satu toko saja; datanya baru benar-benar dihapus bila tidak dipakai toko mana pun */
App.lepasBarang = (b, o) => {
  const q = (b.stok || {})[o] || 0;
  if (q) { DB.mutasiStok.push({ id: uid(), barangId: b.id, outletId: o, qty: -q, sumber: 'hapus barang', ket: 'Dihapus dari ' + App.outletName(o), waktu: new Date().toISOString(), userId: App.user()?.id }); b.stok[o] = 0; }
  b.outlets = (Array.isArray(b.outlets) ? b.outlets : DB.outlets.map((x) => x.id)).filter((x) => x !== o);
  if (DB.outlets.some((x) => App.diOutlet(b, x.id))) return false;
  DB.barang = DB.barang.filter((x) => x.id !== b.id); DB.barang.forEach((x) => { if (x.induk === b.id) delete x.induk; });
  return true;
};
/* total modal FIFO untuk qty yang terjual */
App.fifoModal = (b, o, qty) => {
  const { layers } = App.fifoLayers(b, o);
  let rem = qty, tot = 0;
  for (const l of layers) { if (rem <= 0) break; const q = Math.min(rem, l.qty); tot += q * l.modal; rem -= q; }
  if (rem > 0) tot += rem * (layers.length ? layers[layers.length - 1].modal : App.hargaAktif(b, o).modal);
  return tot;
};
/* rokok keteng: stok bisa dijual = stok batang + bungkus induk × isi (12 / 16 / 20) */
App.indukKeteng = (b) => (b && b.induk ? DB.barang.find((x) => x.id === b.induk) : null);
App.stokJual = (b, o) => {
  const st = (b.stok || {})[o] || 0;
  const ind = App.indukKeteng(b);
  return ind && b.isi > 0 ? Math.max(0, st) + Math.max(0, (ind.stok || {})[o] || 0) * b.isi : st; /* isi per bungkus belum diisi → hanya stok batang */
};
/* katalog per toko: b.outlets = daftar toko yang menjual barang ini (dari data stok masing-masing toko).
   Barang tanpa b.outlets tampil di semua toko. Barang yang masih punya stok di toko itu selalu tampil. */
App.diOutlet = (b, o) => !o || o === 'all' || !Array.isArray(b.outlets) || b.outlets.includes(o) || ((b.stok || {})[o] || 0) !== 0;
App.diOutlets = (b, outs) => outs.some((x) => App.diOutlet(b, x.id || x));
/* ---------- barcode (mesin scan) ---------- */
/* cocokkan barcode; angka nol di depan diabaikan (barcode dari Excel sering kehilangan 0 di depan) */
App.normBarcode = (v) => { const s = String(v || '').trim().toLowerCase().replace(/\s+/g, ''); return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, '') : s; };
App.cariBarcode = (code, o) => {
  const c = String(code || '').trim().toLowerCase(); if (!c) return null;
  const n = App.normBarcode(c);
  return DB.barang.find((x) => String(x.barcode || '').trim().toLowerCase() === c && App.diOutlet(x, o))
    || DB.barang.find((x) => x.barcode && App.normBarcode(x.barcode) === n && App.diOutlet(x, o)) || null;
};
/* barcode bentrok = dipakai barang lain yang dijual di toko yang sama */
App.bcBentrok = (b, v) => DB.barang.find((x) => x.id !== b.id && String(x.barcode || '').trim().toLowerCase() === v.toLowerCase() && DB.outlets.some((o) => App.diOutlet(x, o.id) && App.diOutlet(b, o.id)));
App.setBarcode = (b, v) => { const lain = App.bcBentrok(b, v); if (lain) return lain; b.barcode = v; App.log('barcode barang', `${b.nama}: ${v}`); App.save(); return null; };
App.formBarcode = (b, onDone) => App.modal('Barcode barang', `<div class="bc-scan">
    <div class="bc-ic">${App.ic('barcode', 44)}</div><b class="bc-nama">${esc(b.nama)}</b>
    <p class="small muted">Arahkan mesin scan ke barcode di kemasan barang. Bisa juga ketik angkanya lalu tekan Enter.</p>
    <input id="bc-in" class="bc-in" value="${esc(b.barcode || '')}" placeholder="Scan barcode di sini…" autocomplete="off"><div id="bc-msg" class="small" style="min-height:18px;margin-top:6px"></div></div>`, {
  foot: `${b.barcode ? '<button class="btn danger" id="bc-del">Hapus barcode</button>' : ''}<button class="btn primary" id="bc-ok">Simpan</button>`,
  onMount: (m, close) => {
    const i = $('#bc-in', m); setTimeout(() => { i.focus(); i.select(); }, 30);
    const save = () => {
      const v = i.value.trim(); if (!v) { toast('Scan dulu barcodenya', 'bad'); return i.focus(); }
      const lain = App.setBarcode(b, v);
      if (lain) { $('#bc-msg', m).innerHTML = `<span class="st-txt-habis">Barcode ini sudah dipakai: <b>${esc(lain.nama)}</b></span>`; i.select(); return; }
      close(); toast('Barcode tersimpan: ' + b.nama, 'good'); if (onDone) onDone(b);
    };
    i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } };
    $('#bc-ok', m).onclick = save;
    const d = $('#bc-del', m); if (d) d.onclick = () => { delete b.barcode; App.log('hapus barcode', b.nama); App.save(); close(); toast('Barcode dihapus'); if (onDone) onDone(b); };
  },
});
/* barcode belum terdaftar: pilih barangnya, barcode langsung disimpan ke barang itu */
App.pilihBarangBarcode = (code, o, onPick) => App.modal('Barcode belum terdaftar', `<div class="bc-scan" style="padding-bottom:6px">
    <div class="bc-ic warn">${App.ic('barcode', 36)}</div><div class="bc-code">${esc(code)}</div>
    <p class="small muted">Pilih barang yang barcodenya ini. Selanjutnya cukup di-scan, barang langsung masuk keranjang.</p></div>
  <input id="bp-q" placeholder="Ketik nama barang…" autocomplete="off" style="width:100%"><div id="bp-list" class="bp-list"></div>`, {
  onMount: (m, close) => {
    const q = $('#bp-q', m); setTimeout(() => q.focus(), 30);
    const draw = () => {
      const s = q.value.trim().toLowerCase();
      const ls = DB.barang.filter((b) => !b.blank && App.diOutlet(b, o) && (!s || b.nama.toLowerCase().includes(s))).sort((a, b) => a.nama.localeCompare(b.nama)).slice(0, 40);
      $('#bp-list', m).innerHTML = ls.map((b) => `<button type="button" class="bp-it" data-id="${b.id}"><span><b>${esc(b.nama)}</b><small>${esc(katNama(b.kat))} · stok ${(b.stok || {})[o] || 0}${b.barcode ? ' · barcode lama ' + esc(b.barcode) : ''}</small></span>${App.ic('plus', 16)}</button>`).join('') || '<p class="muted small" style="padding:10px">Barang tidak ditemukan.</p>';
      $$('[data-id]', m).forEach((x) => (x.onclick = () => {
        const b = DB.barang.find((y) => y.id === x.dataset.id);
        const lain = App.setBarcode(b, code); if (lain) return toast('Barcode sudah dipakai ' + lain.nama, 'bad');
        close(); toast('Barcode disimpan ke ' + b.nama, 'good'); onPick(b);
      }));
    };
    q.oninput = draw; draw();
  },
});
/* tangkap input mesin scan (mengetik sangat cepat) di mana pun kursor berada:
   - kursor di luar kolom isian: ≥4 karakter cepat lalu Enter
   - kursor di kolom isian lain (nomor tujuan, jumlah bayar, dll): ≥6 karakter super cepat → teks scan dihapus dari kolom itu, barang masuk keranjang
   - mesin scan tanpa Enter: ≥6 karakter super cepat lalu berhenti
   Kolom cari khusus (k-q kasir, iq inventory) tetap memakai Enter-nya sendiri. onScan mengembalikan true bila scan dipakai. */
App.pasangScanner = (key, onScan) => {
  App._scan = App._scan || {};
  if (App._scan[key]) document.removeEventListener('keydown', App._scan[key], true);
  const KHUSUS = ['k-q', 'iq'];
  let buf = '', last = 0, cepat = true, tgt = null, tm = 0;
  const isian = (t) => t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  const buang = (t, code) => { /* hapus teks scan yang sempat masuk ke kolom isian */
    if (!t || !('value' in t) || !t.isConnected) return;
    const v = String(t.value || ''), i = v.lastIndexOf(code);
    if (i < 0) return;
    t.value = v.slice(0, i) + v.slice(i + code.length);
    t.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const selesai = (viaEnter, e) => {
    clearTimeout(tm);
    const code = buf, t = tgt, semuaCepat = cepat; buf = ''; tgt = null; cepat = true;
    const diKolom = isian(t), khusus = diKolom && KHUSUS.includes(t.id);
    if (khusus && viaEnter) return; /* kolom cari menangani Enter sendiri */
    const sah = viaEnter && !diKolom ? code.length >= 4 : code.length >= 6 && semuaCepat;
    if (!sah) return;
    if (viaEnter && e) { e.preventDefault(); e.stopPropagation(); }
    if (onScan(code) && diKolom) buang(t, code);
  };
  const h = (e) => {
    const t = e.target;
    if (t && t.tagName === 'SELECT') { buf = ''; return; }
    if ($('#modal-root .modal-bg') || e.ctrlKey || e.altKey || e.metaKey) { buf = ''; clearTimeout(tm); return; }
    const now = Date.now(), jeda = now - last;
    last = now;
    if (e.key === 'Enter') { if (buf && jeda <= 80) selesai(true, e); else buf = ''; return; }
    if (e.key.length !== 1) return;
    if (!buf || jeda > 80 || t !== tgt) { buf = ''; cepat = true; tgt = t; }
    else if (jeda > 35) cepat = false;
    buf += e.key;
    clearTimeout(tm);
    tm = setTimeout(() => { if (buf && Date.now() - last >= 150) selesai(false); }, 160);
  };
  App._scan[key] = h; document.addEventListener('keydown', h, true);
};
App.lepasScanner = (key) => { if (App._scan && App._scan[key]) { document.removeEventListener('keydown', App._scan[key], true); delete App._scan[key]; } };
App.masukOutlet = (b, o) => { if (o && o !== 'all' && Array.isArray(b.outlets) && !b.outlets.includes(o)) b.outlets.push(o); };
/* buka bungkus otomatis bila stok keteng kurang: stok bungkus berkurang, stok batang bertambah */
App.bukaBungkus = (b, o, butuh, ref) => {
  const ind = App.indukKeteng(b);
  const st = (b.stok || {})[o] || 0;
  if (!ind || !(b.isi > 0) || st >= butuh) return 0;
  return App.ambilBungkus(b, o, Math.ceil((butuh - Math.max(0, st)) / b.isi), ref);
};
/* pindahkan n bungkus dari stok rokok induk menjadi batang keteng (dipakai kasir & tombol + Stok) */
App.ambilBungkus = (b, o, n, ref) => {
  const ind = App.indukKeteng(b);
  if (!ind || !(n > 0) || !(b.isi > 0)) return 0;
  const st = (b.stok || {})[o] || 0;
  const isi = b.isi;
  const w = new Date(Date.now() - 1000).toISOString();
  const modalBtg = Math.round(App.fifoModal(ind, o, n) / (n * isi));
  const jualBtg = App.hargaAktif(b, o).jual;
  ind.stok[o] = (ind.stok[o] || 0) - n;
  b.stok[o] = st + n * isi;
  const by = App.user()?.id;
  DB.mutasiStok.push({ id: uid(), barangId: ind.id, outletId: o, qty: -n, sumber: 'buka bungkus', ket: `Jadi ${n * isi} batang keteng`, ref, waktu: w, userId: by });
  DB.mutasiStok.push({ id: uid(), barangId: b.id, outletId: o, qty: n * isi, modal: modalBtg, jual: jualBtg, sumber: 'buka bungkus', ket: `Dari ${n} bungkus ${ind.nama} @${isi}`, ref, waktu: w, userId: by });
  return n;
};

/* ---------- UI helper ---------- */
function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  $('#toast-root').appendChild(el);
  setTimeout(() => el.remove(), 3500);
}
App.toast = toast;
App.modal = (title, body, { wide = false, foot = '', onMount } = {}) => {
  const root = $('#modal-root');
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-label="${esc(title)}"><div class="modal-h"><h3>${esc(title)}</h3><button class="x" aria-label="Tutup">×</button></div><div class="modal-b">${body}</div>${foot ? `<div class="modal-f">${foot}</div>` : ''}</div>`;
  root.appendChild(bg);
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  bg.querySelector('.x').onclick = close;
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  const m = bg.querySelector('.modal');
  if (onMount) onMount(m, close);
  return { el: m, close };
};
/* ENTER = SIMPAN. Menekan Enter di kolom isian menjalankan tombol final:
   - di jendela (modal): tombol utama di bawah (Simpan / OK / Proses), atau satu-satunya tombol utama di isinya
   - di halaman (BRILink, Service): tombol bertanda data-enter terdekat
   Kolom yang punya aturan Enter sendiri (scan barcode, cari produk, chat AI) tidak diganggu. */
App.tombolFinal = (el) => {
  const tampil = (b) => b && !b.disabled && b.offsetParent !== null;
  const bg = el.closest('.modal-bg');
  if (bg) {
    if (bg !== $('#modal-root').lastElementChild) return null;
    const f = [...bg.querySelectorAll('.modal-f .btn.primary')].filter(tampil);
    if (f.length) return f.length === 1 ? f[0] : null;
    const b = [...bg.querySelectorAll('.modal-b .btn.primary')].filter(tampil);
    return b.length === 1 ? b[0] : null;
  }
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const b = [...p.querySelectorAll('[data-enter]')].filter(tampil);
    if (b.length) return b.length === 1 ? b[0] : null;
  }
  return null;
};
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
  const t = e.target;
  if (!t || t.tagName !== 'INPUT' || /^(checkbox|radio|file|button|submit|range|color)$/.test(t.type)) return;
  const b = App.tombolFinal(t);
  if (!b) return;
  e.preventDefault();
  t.blur(); /* nilai terakhir disimpan dulu (onchange); halaman bisa digambar ulang */
  setTimeout(() => { const x = b.isConnected ? b : b.id && document.getElementById(b.id); if (x && !x.disabled) x.click(); }, 0);
});
/* PIN: di halaman Claude disimpan sebagai hash (data bersama bisa dibaca semua staf) */
App.hashPin = async (pin, salt) => {
  const s = `${salt}:${pin}:mu-komunika`;
  try { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, '0')).join(''); }
  catch (e) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return 'f' + (h >>> 0).toString(16); }
};
App.checkPin = async (u, pin) => (u.pinHash ? (await App.hashPin(pin, u.id)) === u.pinHash : !!u.pin && u.pin === pin);
App.setUserPin = async (u, pin) => {
  if (App.ARTIFACT) { u.pinHash = await App.hashPin(pin, u.id); delete u.pin; }
  else u.pin = pin;
};
App.hasPin = (u) => !!(u.pinHash || u.pin);

/* dialog di dalam halaman (confirm/prompt bawaan diblokir di halaman Claude) */
App.ask = (msg, { ok = 'Ya', cancel = 'Batal', danger = false } = {}) => new Promise((res) => {
  let done = false;
  const m = App.modal('Konfirmasi', `<p style="white-space:pre-line">${esc(msg)}</p>`, {
    foot: `<button class="btn" data-no>${esc(cancel)}</button><button class="btn ${danger ? 'danger' : 'primary'}" data-yes>${esc(ok)}</button>`,
    onMount: (el, close) => {
      $('[data-yes]', el).onclick = () => { done = true; close(); res(true); };
      $('[data-no]', el).onclick = () => { done = true; close(); res(false); };
    },
  });
  const obs = new MutationObserver(() => { if (!m.el.isConnected) { obs.disconnect(); if (!done) res(false); } });
  obs.observe($('#modal-root'), { childList: true });
});
App.askText = (title, label, { value = '', placeholder = '', ok = 'Simpan' } = {}) => new Promise((res) => {
  let done = false;
  const m = App.modal(title, `<label class="f">${esc(label)}<input id="ask-in" value="${esc(value)}" placeholder="${esc(placeholder)}"></label>`, {
    foot: `<button class="btn" data-no>Batal</button><button class="btn primary" data-yes>${esc(ok)}</button>`,
    onMount: (el, close) => {
      const inp = $('#ask-in', el); setTimeout(() => inp.focus(), 50);
      const yes = () => { done = true; const v = inp.value.trim(); close(); res(v || null); };
      $('[data-yes]', el).onclick = yes; inp.onkeydown = (e) => { if (e.key === 'Enter') yes(); };
      $('[data-no]', el).onclick = () => { done = true; close(); res(null); };
    },
  });
  const obs = new MutationObserver(() => { if (!m.el.isConnected) { obs.disconnect(); if (!done) res(null); } });
  obs.observe($('#modal-root'), { childList: true });
});
/* unduhan: lewat capability downloads di halaman Claude, atau link biasa */
App.download = async (filename, data, mime = 'application/octet-stream') => {
  if (App.ARTIFACT) {
    const dl = await window.claude.use('downloads');
    if (!dl) { toast('Unduhan tidak tersedia di tampilan ini', 'bad'); return false; }
    try { await dl.save({ filename, data: data instanceof Blob ? data : new Blob([data], { type: mime }) }); return true; }
    catch (e) { if (e && e.code !== 'declined') toast('Unduhan gagal: ' + (e.message || e.code), 'bad'); return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: mime }));
  a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  return true;
};
App.logoDataURL = async (oid) => {
  const src = App.logoOf(oid === undefined ? App.outletId() : oid);
  App._logos = App._logos || {};
  if (App._logos[src]) return App._logos[src];
  try { const b = await (await fetch(src)).blob(); App._logos[src] = await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); } catch (e) { App._logos[src] = src; }
  return App._logos[src];
};
/* input rupiah: format saat mengetik */
App.moneyInputs = (root) => {
  $$('input[data-money]', root).forEach((inp) => {
    const fmt = () => { const v = num(inp.value); inp.value = v ? fmtNum(v) : ''; };
    inp.addEventListener('input', () => { const pos = inp.value.length - inp.selectionStart; fmt(); const p = Math.max(0, inp.value.length - pos); inp.setSelectionRange(p, p); });
    fmt();
  });
};
App.barChart = (series, keys, opts = {}) => {
  /* series: [{label, values:{key:val}}], keys: [{id, warna, nama}] */
  const max = Math.max(1, ...series.map((s) => keys.reduce((a, k) => a + Math.max(0, s.values[k.id] || 0), 0)));
  const every = Math.ceil(series.length / 15);
  return `<div class="bars" style="height:${opts.h || 180}px">${series
    .map((s) => {
      const tot = keys.reduce((a, k) => a + (s.values[k.id] || 0), 0);
      const tip = s.label + '\n' + keys.filter((k) => s.values[k.id]).map((k) => `${k.nama}: ${rp(s.values[k.id])}`).join('\n') + `\nTotal: ${rp(tot)}`;
      return `<div class="b" data-tip="${esc(tip)}">${keys.map((k) => `<span style="height:${(Math.max(0, s.values[k.id] || 0) / max) * ((opts.h || 180) - 10)}px;background:${k.warna}"></span>`).join('')}</div>`;
    })
    .join('')}</div><div class="bar-x">${series.map((s, i) => `<span>${i % every === 0 ? esc(s.short || s.label) : ''}</span>`).join('')}</div>${
    keys.length > 1 ? `<div class="legend">${keys.map((k) => `<span><i style="background:${k.warna}"></i>${esc(k.nama)}</span>`).join('')}</div>` : ''
  }`;
};
App.csv = (filename, rows) => {
  const s = rows.map((r) => r.map((c) => { const v = String(c ?? ''); return /[",;\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';')).join('\r\n');
  App.download(filename, new Blob(['﻿' + s], { type: 'text/csv;charset=utf-8' }));
};
App.printHTML = async (html, paper, filename = 'cetak.html') => {
  if (App.ARTIFACT) {
    /* cetak diblokir di halaman Claude: unduh file HTML yang langsung membuka dialog cetak saat dibuka */
    const logo = await App.logoDataURL();
    let css = '';
    try { css = await (await fetch('styles.css')).text(); } catch (e) {}
    const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(filename)}</title><style>${css}\nbody{background:#fff} #print-area{display:block}</style></head><body><div id="print-area" style="--paper:${paper || (DB.settings.kertas || '58') + 'mm'}">${html.replace(/assets\/logo\.jpg/g, logo)}</div><script>window.onload=function(){setTimeout(function(){window.print()},300)}<\/script></body></html>`;
    return App.download(filename, doc, 'text/html');
  }
  const pa = $('#print-area');
  pa.innerHTML = html;
  pa.style.setProperty('--paper', paper || (DB.settings.kertas || '58') + 'mm');
  /* struk (tanpa ukuran khusus): beri tahu browser ukuran kertas gulungan — lebar 58/80mm, panjang mengikuti isi —
     supaya tidak perlu memilih "Paper size" di jendela cetak */
  let st = $('#print-size');
  if (!st) { st = document.createElement('style'); st.id = 'print-size'; document.head.appendChild(st); }
  st.textContent = '';
  if (!paper) {
    const lebar = String(DB.settings.kertas) === '80' ? 80 : 58;
    await Promise.all($$('img', pa).map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 1500); }))));
    pa.classList.add('ukur');
    const mm = Math.ceil((pa.getBoundingClientRect().height * 25.4) / 96) + 6;
    pa.classList.remove('ukur');
    /* panjang minimal sedikit di atas lebar, agar browser tidak memutar kertas jadi landscape */
    st.textContent = `@media print { @page { size: ${lebar}mm ${Math.max(mm, lebar + 2)}mm; margin: 0; } html, body { margin: 0 !important; padding: 0 !important; width: ${lebar}mm; min-height: 0 !important; height: auto !important; } }`;
  }
  setTimeout(() => window.print(), 150);
};
App.setTheme = (t) => { document.documentElement.setAttribute('data-theme', t === 'maroon' ? 'mu' : t === 'pink' ? 'orange' : t || 'sage'); };
App.THEMES = [
  { id: 'sage', nama: 'Hijau Sage', c: '#DCE3D8', b: '#4B6B57' },
  { id: 'warm', nama: 'Warm Putih', c: '#FFFBF5', b: '#1F3A5F' },
  { id: 'biru', nama: 'Biru Muda', c: '#E4F0FA', b: '#2F80C0' },
  { id: 'mu', nama: 'Hitam Putih', c: '#F3F3F4', b: '#111111' },
  { id: 'orange', nama: 'Soft Orange', c: '#FFE7D1', b: '#F07A1A' },
];
App.nextNo = (prefix) => {
  DB.counter = DB.counter || {};
  const k = prefix + dstr().replace(/-/g, '');
  DB.counter[k] = (DB.counter[k] || 0) + 1;
  /* di cloud, nomor diberi kode kasir agar tidak bentrok antar perangkat */
  const raw = (App.user()?.id || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
  const tag = App.cloud && App.cloud.on ? (raw.length <= 6 ? raw : raw.slice(-4)) : '';
  return `${prefix}${dstr().replace(/-/g, '').slice(2)}${tag}${String(DB.counter[k]).padStart(4, '0')}`;
};
