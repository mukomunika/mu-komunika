/* Mode cloud (Supabase). Aktif otomatis bila config.js berisi supabaseUrl & supabaseAnonKey.
   Data aplikasi tetap objek DB yang sama; lapisan ini memuat, menyimpan perubahan (diff), dan menerima update realtime. */
'use strict';
(() => {
  const C = window.MU_CONFIG || {};
  const Cloud = (App.cloud = { on: !!(C.supabaseUrl && C.supabaseAnonKey), sb: null, uid: null, loadedFrom: null, status: 'idle' });
  if (!Cloud.on) return;
  const DOMAIN = C.emailDomain || 'mu-komunika.app';
  const LOAD_DAYS = C.loadDays || 62;
  const SEP = '\u0001';
  const isoDay = (d) => new Date(d + 'T12:00:00').toISOString();

  /* ---------- peta koleksi ---------- */
  const A = (o) => ({ kind: 'array', ...o });
  const SPEC = {
    outlets: A({}), kanal: A({ clean: (k) => (k.api ? { ...k, api: { ...k.api, pin: '', password: '' } } : k) }), produkSP: A({}),
    barang: A({ clean: (b) => { const { stok, ...r } = b; return r; } }), pelanggan: A({}),
    users: A({ readOnly: true, user: (x) => x.id }),
    transaksi: A({ outlet: (x) => x.outletId, user: (x) => x.kasirId, waktu: (x) => x.waktu }),
    pengeluaran: A({ outlet: (x) => x.outletId, user: (x) => x.kasirId, waktu: (x) => x.waktu }),
    mutasiSaldo: A({ outlet: (x) => x.outletId, user: (x) => x.userId, waktu: (x) => x.waktu }),
    shifts: A({ outlet: (x) => x.outletId, user: (x) => x.kasirId, waktu: (x) => x.buka }),
    mutasiStok: A({ outlet: (x) => x.outletId, user: (x) => x.userId, waktu: (x) => x.waktu }),
    absensi: A({ outlet: (x) => x.outletId, user: (x) => x.userId, waktu: (x) => isoDay(x.tanggal) }),
    kasbon: A({ user: (x) => x.userId, waktu: (x) => isoDay(x.tanggal) }),
    bonus: A({ user: (x) => x.userId, waktu: (x) => isoDay(x.tanggal) }),
    gajiBayar: A({ user: (x) => x.userId, waktu: (x) => x.waktu }),
    log: A({ user: (x) => x.userId, waktu: (x) => x.t }),
    beban: A({ outlet: (x) => x.outletId, user: (x) => x.userId, waktu: (x) => x.waktu }),
    pembelian: A({ outlet: (x) => x.outletId, user: (x) => x.userId, waktu: (x) => x.waktu }),
    supplier: A({}),
    serviceTiket: A({ outlet: (x) => x.outletId, user: (x) => x.oleh, waktu: (x) => x.waktu }),
    tarif: { kind: 'single' },
    settings: { kind: 'single', clean: (s) => ({ ...s, apiKey: '' }) },
    counter: { kind: 'own' }, aiChats: { kind: 'own' }, prefs: { kind: 'own' },
  };
  const RANGED = ['transaksi', 'pengeluaran', 'mutasiSaldo', 'shifts', 'mutasiStok', 'absensi', 'log', 'kasbon', 'bonus', 'gajiBayar', 'beban', 'pembelian'];

  /* JSON stabil (urutan kunci) agar cocok dengan jsonb dari server */
  const stable = (v) => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map((x) => (x === undefined ? 'null' : stable(x))).join(',') + ']';
    return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  };
  const plain = (v) => JSON.parse(JSON.stringify(v));
  const sigOf = (r) => stable(r.data) + SEP + (r.outlet_id || '') + SEP + (r.user_id || '');
  const keyOf = (c, id) => c + SEP + id;
  const snap = new Map();

  function rowsNow() {
    const out = new Map();
    const me = Cloud.uid;
    for (const [c, s] of Object.entries(SPEC)) {
      if (s.kind === 'array') {
        (DB[c] || []).forEach((x) => {
          if (!x || !x.id) return;
          const data = plain(s.clean ? s.clean(x) : x);
          const r = { collection: c, id: String(x.id), outlet_id: s.outlet ? s.outlet(x) || null : null, user_id: s.user ? s.user(x) || null : null, waktu: s.waktu ? s.waktu(x) || null : null, data };
          r.sig = sigOf(r); r.readOnly = !!s.readOnly;
          out.set(keyOf(c, r.id), r);
        });
      } else if (s.kind === 'single') {
        if (!DB[c]) continue;
        const r = { collection: c, id: 'main', outlet_id: null, user_id: null, waktu: null, data: plain(s.clean ? s.clean(DB[c]) : DB[c]) };
        r.sig = sigOf(r); out.set(keyOf(c, 'main'), r);
      } else if (s.kind === 'own' && me) {
        const data = c === 'counter' ? DB.counter || {} : c === 'aiChats' ? { messages: (DB.aiChats || {})[me] || [] } : { theme: (DB.users.find((u) => u.id === me) || {}).theme || 'sage' };
        const r = { collection: c === 'aiChats' ? 'ai_chats' : c, id: me, outlet_id: null, user_id: me, waktu: null, data: plain(data) };
        r.sig = sigOf(r); out.set(keyOf(r.collection, me), r);
      }
    }
    return out;
  }

  function blankDB() {
    const t = App.seed(false);
    return { version: 1, outlets: [], users: [], kanal: [], tarif: t.tarif, produkSP: [], barang: [], transaksi: [], pengeluaran: [], mutasiSaldo: [], shifts: [], mutasiStok: [],
      absensi: [], kasbon: [], bonus: [], gajiBayar: [], pelanggan: [], beban: [], supplier: [], pembelian: [], serviceTiket: [], aiChats: {}, log: [], counter: {}, settings: { ...t.settings, demo: false } };
  }

  /* Gabungkan perubahan barang dari dua HP. base = data terakhir yang sama-sama diketahui, server = data di server,
     lokal = data di HP ini. Kolom yang tidak diubah di HP ini mengikuti server; harga per toko memakai yang
     paling baru ditetapkan. Tanpa ini, HP yang datanya tertinggal mengembalikan harga / nama lama. */
  const gabungBarang = (base, server, lokal) => {
    const out = { ...server };
    if (base) new Set([...Object.keys(base), ...Object.keys(lokal)]).forEach((k) => {
      if (k === 'harga' || stable(lokal[k] === undefined ? null : lokal[k]) === stable(base[k] === undefined ? null : base[k])) return;
      if (lokal[k] === undefined) delete out[k]; else out[k] = lokal[k];
    });
    const h = { ...(server.harga || {}) };
    Object.entries(lokal.harga || {}).forEach(([o, r]) => { if (!h[o] || r.t > h[o].t) h[o] = r; });
    if (Object.keys(h).length) out.harga = h;
    return out;
  };
  const dasar = (c, id) => { const s = snap.get(keyOf(c, id)); return s ? JSON.parse(s.split(SEP)[0]) : null; };
  const bersih = (b) => { const { stok, ...r } = b; return plain(r); };

  /* masukkan satu baris server ke DB */
  function applyRow(r, fromServer) {
    const c = r.collection === 'ai_chats' ? 'aiChats' : r.collection;
    const s = SPEC[c];
    if (!s) return;
    let d = r.data;
    const sigServer = fromServer ? sigOf({ data: s.clean ? plain(s.clean(d)) : d, outlet_id: r.outlet_id, user_id: r.user_id }) : '';
    if (s.kind === 'array') {
      const arr = DB[c] || (DB[c] = []);
      const i = arr.findIndex((x) => x.id === r.id);
      if (c === 'barang' && i >= 0) {
        const lokal = bersih(arr[i]);
        if (fromServer) { const g = gabungBarang(dasar(c, r.id), bersih(d), lokal); if (stable(g) !== stable(bersih(d))) { d = g; Cloud.queue(); } }
        else d = gabungBarang(r.base || null, lokal, d); /* perubahan tertunda dari sesi lalu */
      }
      if (c === 'barang') d.stok = i >= 0 ? arr[i].stok : d.stok || {};
      if (c === 'kanal' && d.api && i >= 0 && arr[i].api) { d.api.pin = arr[i].api.pin || ''; d.api.password = arr[i].api.password || ''; }
      if (i >= 0) arr[i] = d; else arr.push(d);
    } else if (s.kind === 'single') DB[c] = c === 'settings' ? { ...DB.settings, ...d, apiKey: '' } : d;
    else if (c === 'counter') DB.counter = d;
    else if (c === 'aiChats') DB.aiChats[r.id] = d.messages || [];
    else if (c === 'prefs') Cloud.prefs = d;
    if (fromServer) snap.set(keyOf(r.collection, r.id), sigServer);
  }
  function removeLocal(c0, id) {
    const c = c0 === 'ai_chats' ? 'aiChats' : c0;
    if (SPEC[c] && SPEC[c].kind === 'array' && DB[c]) DB[c] = DB[c].filter((x) => x.id !== id);
    snap.delete(keyOf(c0, id));
  }

  async function fetchAll(build) {
    const all = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await build().range(from, from + 999);
      if (error) throw error;
      all.push(...data);
      if (data.length < 1000) break;
    }
    return all;
  }
  const COLS = 'collection,id,outlet_id,user_id,waktu,data,updated_at';
  /* jam server terakhir yang sudah diterima — dipakai untuk menyusul perubahan yang terlewat */
  let seenAt = '';
  const lihat = (r) => { if (r && r.updated_at && r.updated_at > seenAt) seenAt = r.updated_at; };

  /* ---------- antrean data yang belum terkirim ----------
     Disimpan di IndexedDB (kapasitas besar, tidak penuh oleh foto absensi / ratusan barang) dan dicatat SEBELUM dikirim,
     sehingga data yang dimasukkan saat offline tetap ada walau halaman ditutup, dimuat ulang, atau login ulang.
     localStorage lama (mu_pending_<uid>) tetap dibaca agar antrean dari versi sebelumnya ikut terkirim. */
  const IDB = (() => {
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
      const r = indexedDB.open('mu_antrean', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result); r.onerror = () => { dbp = null; rej(r.error); };
    }));
    const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => { const t = db.transaction('kv', mode); const q = fn(t.objectStore('kv')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
    return { get: (k) => tx('readonly', (st) => st.get(k)), set: (k, v) => tx('readwrite', (st) => st.put(v, k)), del: (k) => tx('readwrite', (st) => st.delete(k)), keys: () => tx('readonly', (st) => st.getAllKeys()) };
  })();
  const kunciAntre = () => 'pending_' + Cloud.uid;
  const lsAntre = () => { try { return JSON.parse(localStorage.getItem('mu_pending_' + Cloud.uid) || '[]') || []; } catch (e) { return []; } };
  Cloud.antreN = 0;
  async function bacaAntre() {
    let a = [];
    try { a = (await IDB.get(kunciAntre())) || []; } catch (e) { console.warn('antrean IndexedDB tidak terbaca', e); }
    const m = new Map();
    [...lsAntre(), ...a].forEach((r) => r && r.collection && m.set(r.collection + SEP + r.id, r)); /* IndexedDB lebih baru */
    return [...m.values()];
  }
  async function simpanAntre(rows) {
    Cloud.antreN = rows.length;
    try {
      if (rows.length) await IDB.set(kunciAntre(), rows); else await IDB.del(kunciAntre());
      try { localStorage.removeItem('mu_pending_' + Cloud.uid); } catch (e) {}
    } catch (e) {
      /* IndexedDB tidak bisa dipakai: cadangan ke localStorage, dan beri tahu bila itu pun penuh */
      try { if (rows.length) localStorage.setItem('mu_pending_' + Cloud.uid, JSON.stringify(rows)); else localStorage.removeItem('mu_pending_' + Cloud.uid); }
      catch (x) { if (!simpanAntre.warned) { simpanAntre.warned = true; toast('Penyimpanan perangkat penuh: jangan tutup aplikasi sampai status Tersinkron.', 'bad'); } }
    }
  }
  /* antrean milik akun LAIN yang pernah login di perangkat ini (kasir bergantian di satu HP / laptop).
     Dulu data itu hanya terkirim bila akun tersebut login lagi di perangkat yang sama → penjualan tidak masuk laporan. */
  async function antreLain() {
    const out = [];
    try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('mu_pending_') && k !== 'mu_pending_' + Cloud.uid) { const rows = JSON.parse(localStorage.getItem(k) || '[]') || []; if (rows.length) out.push({ uid: k.slice(11), rows }); } } } catch (e) {}
    try { for (const k of (await IDB.keys()) || []) { if (String(k).startsWith('pending_') && k !== kunciAntre()) { const rows = (await IDB.get(k)) || []; if (rows.length) out.push({ uid: String(k).slice(8), rows }); } } } catch (e) {}
    return out;
  }
  Cloud.antreLainN = 0;
  const belumTerkirim = (now) => [...now.values()].filter((r) => !r.readOnly && snap.get(keyOf(r.collection, r.id)) !== r.sig).map((r) => ({ ...strip(r), ...(r.collection === 'barang' ? { base: dasar('barang', r.id) } : {}) }));

  /* ---------- muat awal ---------- */
  Cloud.load = async () => {
    DB = blankDB();
    snap.clear();
    const fromDay = addDays(dstr(), -LOAD_DAYS);
    const fromIso = new Date(dayStart(fromDay)).toISOString();
    const nonRanged = Object.keys(SPEC).filter((c) => !RANGED.includes(c)).map((c) => (c === 'aiChats' ? 'ai_chats' : c));
    const [a, b, c, m0] = await Promise.all([
      fetchAll(() => Cloud.sb.from('records').select(COLS).in('collection', nonRanged).order('id')),
      fetchAll(() => Cloud.sb.from('records').select(COLS).in('collection', RANGED).gte('waktu', fromIso).order('waktu').order('id')),
      fetchAll(() => Cloud.sb.from('records').select(COLS).eq('collection', 'shifts').eq('data->>status', 'open').order('id')),
      /* stok masuk yang lebih lama dari rentang tetap dimuat: dasar hitungan modal (FIFO) */
      fetchAll(() => Cloud.sb.from('records').select(COLS).eq('collection', 'mutasiStok').lt('waktu', fromIso).not('data->>modal', 'is', null).order('waktu').order('id')),
    ]);
    seenAt = '';
    [...a, ...b, ...c, ...m0].forEach((r) => { lihat(r); applyRow(r, true); });
    /* ringkasan stok diambil bertahap: server hanya mengirim maksimal 1000 baris per permintaan */
    const st = await fetchAll(() => Cloud.sb.rpc('stok_summary').order('barang_id').order('outlet_id'));
    DB.barang.forEach((x) => (x.stok = {}));
    (st || []).forEach((s) => { const x = DB.barang.find((y) => y.id === s.barang_id); if (x) x.stok[s.outlet_id] = Number(s.qty); });
    const me = DB.users.find((u) => u.id === Cloud.uid);
    if (me && Cloud.prefs) me.theme = Cloud.prefs.theme || me.theme;
    Cloud.loadedFrom = fromDay;
    /* perubahan yang belum terkirim dari sesi sebelumnya */
    const pend = await bacaAntre();
    Cloud.antreN = pend.length;
    pend.forEach((r) => applyRow(r, false));
    if (pend.length) console.info('antrean dari sesi sebelumnya:', pend.length, 'data');
    /* ikut kirim data tertunda akun lain di perangkat ini — hanya data yang BELUM ada di server (tidak menimpa
       perubahan terbaru). Antrean akun itu tidak dihapus di sini; bersih sendiri saat akun itu login lagi. */
    let nLain = 0;
    for (const x of await antreLain()) x.rows.forEach((r) => { const sp = r && SPEC[r.collection]; if (!sp || sp.kind !== 'array' || r.collection === 'barang' || snap.has(keyOf(r.collection, r.id)) || (DB[r.collection] || []).some((y) => y.id === r.id)) return; applyRow(r, false); nLain++; });
    Cloud.antreLainN = nLain;
    if (nLain) { console.info('data tertunda akun lain ikut dikirim:', nLain); toast(`${nLain} data tertunda dari akun lain di perangkat ini ikut dikirim`, 'good'); }
    const boleh = DB.outlets.filter((o) => !me || !me.usahaAkses || (o.usaha || 'mu') === me.usahaAkses);
    if (App.kunciHarga(boleh) || pend.length || nLain) Cloud.queue();
  };

  /* semua data di server (tanpa batas hari) dalam bentuk yang sama dengan DB, untuk file backup */
  Cloud.semuaData = async (onN) => {
    if (Cloud.status === 'offline') throw new Error('internet terputus');
    const out = blankDB(); let n = 0;
    for (let akhir = null; ;) {
      let q = Cloud.sb.from('records').select('collection,id,data').order('collection').order('id').limit(1000);
      if (akhir) q = q.or(`collection.gt.${akhir.collection},and(collection.eq.${akhir.collection},id.gt."${akhir.id}")`);
      const { data, error } = await q;
      if (error) throw error;
      data.forEach((r) => {
        const c = r.collection === 'ai_chats' ? 'aiChats' : r.collection, s = SPEC[c];
        if (!s) return;
        if (s.kind === 'array') out[c].push(r.data); else if (s.kind === 'single') out[c] = r.data;
      });
      n += data.length; onN(n);
      if (data.length < 1000) break;
      akhir = data[data.length - 1];
    }
    const st = await fetchAll(() => Cloud.sb.rpc('stok_summary').order('barang_id').order('outlet_id'));
    const ix = new Map(out.barang.map((b) => [b.id, b]));
    out.barang.forEach((b) => (b.stok = {}));
    st.forEach((s) => { const b = ix.get(s.barang_id); if (b) b.stok[s.outlet_id] = Number(s.qty); });
    return out;
  };

  /* laporan meminta rentang lebih lama dari yang dimuat */
  Cloud.ensureRange = async (d1) => {
    if (!Cloud.loadedFrom || d1 >= Cloud.loadedFrom) return false;
    const rows = await fetchAll(() => Cloud.sb.from('records').select(COLS).in('collection', RANGED)
      .gte('waktu', new Date(dayStart(d1)).toISOString()).lt('waktu', new Date(dayStart(Cloud.loadedFrom)).toISOString()).order('waktu').order('id'));
    rows.forEach((r) => { if (!snap.has(keyOf(r.collection, r.id))) applyRow(r, true); });
    Cloud.loadedFrom = d1;
    return true;
  };

  /* ---------- simpan (diff) ---------- */
  let timer = null, syncing = false, again = false, warned = false;
  Cloud.queue = () => { clearTimeout(timer); setStatus('saving'); timer = setTimeout(sync, 400); };
  const strip = (r) => ({ collection: r.collection, id: r.id, outlet_id: r.outlet_id, user_id: r.user_id, waktu: r.waktu, data: r.data });
  const isRls = (e) => e && (e.code === '42501' || /row-level security/i.test(e.message || ''));
  /* jenis gagal:
     'net'   = internet putus / server tidak terjangkau → kirim ulang semuanya nanti
     'auth'  = sesi login habis → pulihkan sesi otomatis, bila gagal minta PIN (tanpa memuat ulang, data tetap aman)
     'besar' = server menjawab tetapi tidak sanggup (kiriman terlalu besar / kehabisan waktu) → kiriman dipecah lebih kecil
     'data'  = server menolak data tertentu → data itu disisihkan, data lain jalan terus */
  const jenisGagal = (e, status) => {
    const m = String((e && (e.message || e)) || ''), code = (e && e.code) || '';
    if (status === 401 || /^PGRST30[0-9]$/.test(code) || /jwt|refresh token|not authenticated|invalid claim/i.test(m)) return 'auth';
    if (status === 413 || status === 500 || status === 504 || code === '57014' || /too large|payload|statement timeout|canceling statement/i.test(m)) return 'besar';
    if (!status || status === 502 || status === 503 || status === 408 || status === 429 || /failed to fetch|network|load failed|aborted/i.test(m)) return 'net';
    return 'data';
  };
  Cloud.gagal = []; /* data yang ditolak server: [{collection, id, ket, pesan, kode}] */
  Cloud.lastErr = null;
  const catatGagal = (r, e) => {
    const ket = r.collection + ' ' + (r.data && (r.data.nama || r.data.no || r.data.menu || '')) + ' #' + r.id;
    Cloud.gagal = Cloud.gagal.filter((x) => !(x.collection === r.collection && x.id === r.id));
    Cloud.gagal.push({ collection: r.collection, id: r.id, ket: ket.trim(), pesan: (e && e.message) || String(e), kode: (e && e.code) || '' });
  };

  /* kiriman dibatasi jumlah baris DAN ukuran, supaya tidak pernah ditolak server karena terlalu besar */
  const MAX_BARIS = 100, MAX_BYTE = 600000;
  async function writeRows(rows, insert) {
    let chunk = [], byte = 0;
    for (const r of rows) {
      const n = JSON.stringify(r.data).length + 200;
      if (chunk.length && (chunk.length >= MAX_BARIS || byte + n > MAX_BYTE)) { await tulis(chunk, insert); chunk = []; byte = 0; }
      chunk.push(r); byte += n;
    }
    if (chunk.length) await tulis(chunk, insert);
  }
  async function tulis(chunk, insert) {
    const q = Cloud.sb.from('records');
    const { error, status } = insert ? await q.insert(chunk.map(strip)) : await q.upsert(chunk.map(strip));
    if (!error || (insert && error.code === '23505' && chunk.length === 1)) { chunk.forEach((r) => { snap.set(keyOf(r.collection, r.id), r.sig); Cloud.gagal = Cloud.gagal.filter((x) => !(x.collection === r.collection && x.id === r.id)); }); return; }
    const jenis = isRls(error) ? 'data' : jenisGagal(error, status);
    if (jenis === 'net' || jenis === 'auth') { error.jenis = jenis; throw error; } /* kirim ulang semuanya nanti */
    /* terlalu besar / sebagian ditolak: pecah dua terus sampai ketemu data yang bermasalah, data lain tetap tersimpan */
    if (chunk.length > 1) { const h = Math.ceil(chunk.length / 2); await tulis(chunk.slice(0, h), insert); await tulis(chunk.slice(h), insert); return; }
    /* data harian (transaksi, kas, absensi, …) tidak pernah dibuang: tetap di antrean & terlihat di status */
    if (isRls(error) && !RANGED.includes(chunk[0].collection)) { snap.set(keyOf(chunk[0].collection, chunk[0].id), chunk[0].sig); if (!warned) { warned = true; toast('Sebagian perubahan ditolak karena hak akses.', 'bad'); } return; }
    console.warn('data ditolak server', chunk[0].collection, chunk[0].id, status, error);
    catatGagal(chunk[0], error); /* tetap di antrean & dicoba lagi tiap menit; data lain jalan terus */
  }

  /* Jam / tanggal perangkat salah → transaksi tercatat di tanggal lain dan tidak muncul di laporan hari itu.
     Setelah menyimpan, bandingkan jam perangkat dengan jam server (updated_at data yang baru disimpan). */
  async function cekJam() {
    Cloud.jamDicek = true;
    try {
      const t0 = Date.now();
      const { data } = await Cloud.sb.from('records').select('updated_at').order('updated_at', { ascending: false }).limit(1);
      const t1 = Date.now();
      if (!data || !data[0] || !data[0].updated_at) return;
      const server = new Date(data[0].updated_at).getTime();
      if (server <= t0 - 120000) return; /* bukan data yang baru saja disimpan */
      const selisih = (t0 + t1) / 2 - server;
      Cloud.selisihJam = selisih;
      if (Math.abs(selisih) > 10 * 60000) {
        const mnt = Math.round(Math.abs(selisih) / 60000);
        const teks = mnt >= 1440 ? Math.round(mnt / 1440) + ' hari' : mnt >= 60 ? Math.round(mnt / 60) + ' jam' : mnt + ' menit';
        App.modal('⚠️ Jam / tanggal perangkat salah', `<div class="alert warn"><div>Jam di perangkat ini <b>${selisih > 0 ? 'lebih cepat' : 'terlambat'} ${teks}</b> dari jam server
          (sekarang seharusnya <b>${fmtTglJam(new Date(server + (t1 - t0) / 2).toISOString())}</b>).</div></div>
          <p>Transaksi yang dimasukkan akan tercatat di <b>tanggal / jam yang salah</b>, sehingga tidak muncul di laporan hari ini.</p>
          <p>Perbaiki: buka <b>Pengaturan HP → Tanggal & waktu</b> → aktifkan <b>Tanggal & waktu otomatis</b> dan <b>Zona waktu otomatis</b>, lalu buka lagi aplikasi.</p>`, {});
      }
    } catch (e) { Cloud.jamDicek = false; }
  }

  /* ---------- sesi login: pulihkan otomatis; bila tidak bisa, minta PIN di tempat (tanpa memuat ulang) ---------- */
  async function pulihkanSesi() {
    try {
      const { data, error } = await Cloud.sb.auth.refreshSession();
      return !error && data && data.session && data.session.user.id === Cloud.uid;
    } catch (e) { return false; }
  }
  Cloud.masukLagi = () => {
    if ($('#ml-p') || !App.user()) return; /* jendelanya sudah terbuka */
    const me = App.user();
    App.modal('Masuk lagi', `<p>Sesi login di perangkat ini berakhir. <b>Data yang belum terkirim tetap aman</b> dan langsung dikirim setelah Anda memasukkan PIN.</p>
      <label class="f">Username<input id="ml-u" autocapitalize="none" value="${esc(me.username || App.ls.get('mu_last_user') || '')}" ${me.username ? 'disabled' : ''}></label>
      <label class="f" style="margin-top:10px">PIN<input id="ml-p" class="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password"></label>
      <p class="small" id="ml-msg" style="color:var(--bad);min-height:18px"></p>`, {
      foot: '<button class="btn primary" id="ml-go">Masuk</button>',
      onMount: (m, close) => {
        const go = async () => {
          const pin = $('#ml-p', m).value, un = $('#ml-u', m).value.trim(); if (!pin || !un) return;
          $('#ml-go', m).disabled = true; $('#ml-msg', m).textContent = '';
          const { data, error } = await Cloud.sb.auth.signInWithPassword({ email: Cloud.email(un), password: pin });
          if (error || !data.user) { $('#ml-go', m).disabled = false; $('#ml-p', m).value = ''; return ($('#ml-msg', m).textContent = error && /invalid/i.test(error.message) ? 'PIN salah' : error && /banned/i.test(error.message) ? 'Akun dinonaktifkan owner' : (error && error.message) || 'Gagal masuk'); }
          if (data.user.id !== Cloud.uid) { await Cloud.sb.auth.signOut(); $('#ml-go', m).disabled = false; return ($('#ml-msg', m).textContent = 'Akun berbeda. Masuk dengan akun yang sama.'); }
          close(); toast('Berhasil masuk lagi. Data dikirim…', 'good'); Cloud.queue();
        };
        $('#ml-go', m).onclick = go;
        $('#ml-p', m).onkeydown = (e) => { if (e.key === 'Enter') go(); };
        setTimeout(() => $('#ml-p', m) && $('#ml-p', m).focus(), 50);
      },
    });
  };

  /* sebelum menyimpan barang yang sudah ada: ambil data terbaru di server lalu gabungkan */
  async function segarkanBarang(ups) {
    const ls = ups.filter((r) => r.collection === 'barang');
    for (let i = 0; i < ls.length; i += 100) {
      const ch = ls.slice(i, i + 100);
      const { data, error } = await Cloud.sb.from('records').select(COLS).eq('collection', 'barang').in('id', ch.map((r) => r.id));
      if (error) { error.jenis = jenisGagal(error); throw error; }
      const srv = new Map(data.map((x) => [x.id, x]));
      ch.forEach((r) => {
        const x = srv.get(r.id);
        if (!x) { removeLocal('barang', r.id); r.batal = true; return; } /* sudah dihapus dari HP lain */
        const g = gabungBarang(dasar('barang', r.id), bersih(x.data), r.data);
        r.data = g; r.sig = sigOf(r);
        const b = DB.barang.find((y) => y.id === r.id);
        if (b) { const st = b.stok, skr = bersih(b), asal = JSON.parse(now_.get(r.id)); const f = gabungBarang(asal, g, skr); Object.keys(b).forEach((k) => { if (k !== 'stok' && !(k in f)) delete b[k]; }); Object.assign(b, f); b.stok = st; }
      });
    }
    return ups.filter((r) => !r.batal);
  }
  const now_ = new Map(); /* isi barang saat penyimpanan dimulai */

  async function sync() {
    if (syncing) { again = true; return; }
    syncing = true;
    let now;
    try {
      /* tanpa sesi login, server memperlakukan kiriman sebagai tamu → ditolak & bisa dikira "tidak berhak" (data hilang). Cek dulu. */
      now = rowsNow();
      const { data: ses } = await Cloud.sb.auth.getSession();
      if (!ses || !ses.session) { const e = new Error('Sesi login tidak ada / sudah habis'); e.jenis = 'auth'; throw e; }
      const ins = [], ups = [], dels = [];
      for (const [k, r] of now) { if (r.readOnly) continue; const old = snap.get(k); if (old === r.sig) continue; (old === undefined ? ins : ups).push(r); }
      for (const k of snap.keys()) if (!now.has(k)) {
        const [c, id] = k.split(SEP); const s = SPEC[c === 'ai_chats' ? 'aiChats' : c];
        /* transaksi tidak pernah dihapus aplikasi (dibatalkan = status 'batal'): bila hilang dari perangkat ini
           (data perangkat tidak lengkap / rusak), JANGAN hapus dari server */
        if (c === 'transaksi') { snap.delete(k); continue; }
        if (s && !s.readOnly && s.kind === 'array') dels.push([c, id]);
      }
      if (ins.length || ups.length) await simpanAntre(belumTerkirim(now)); /* catat dulu, baru kirim */
      if (ins.length) await writeRows(ins, true);
      now_.clear(); ups.forEach((r) => { if (r.collection === 'barang') now_.set(r.id, JSON.stringify(r.data)); });
      const kirim = await segarkanBarang(ups);
      if (kirim.length) await writeRows(kirim, false);
      for (const [c, id] of dels) { const { error, status } = await Cloud.sb.from('records').delete().eq('collection', c).eq('id', id); if (error && !isRls(error)) { error.jenis = jenisGagal(error, status); throw error; } snap.delete(keyOf(c, id)); }
      Cloud.lastErr = null;
      if (ins.length && !Cloud.jamDicek) cekJam();
      await simpanAntre(belumTerkirim(rowsNow())); /* hitung ulang: barang yang dihapus/digabung sudah berubah */
      if (Cloud.gagal.length) { setStatus('partial'); setTimeout(sync, 60000); } else setStatus('ok');
    } catch (e) {
      console.warn('sync gagal', e);
      Cloud.lastErr = { jenis: e.jenis || jenisGagal(e), pesan: (e && e.message) || String(e), kode: (e && e.code) || '', t: new Date().toISOString() };
      if (Cloud.lastErr.jenis === 'auth' && !Cloud.pulihJalan) {
        Cloud.pulihJalan = true;
        pulihkanSesi().then((ok) => { Cloud.pulihJalan = false; if (ok) Cloud.queue(); else Cloud.masukLagi(); });
      }
      try { if (now) await simpanAntre(belumTerkirim(now)); } catch (x) {}
      setStatus('offline');
      setTimeout(sync, 15000);
    } finally {
      syncing = false;
      if (again) { again = false; sync(); }
    }
  }
  window.addEventListener('online', () => Cloud.queue());
  window.addEventListener('beforeunload', (e) => { if (Cloud.status !== 'ok' && Cloud.status !== 'idle') { e.preventDefault(); e.returnValue = ''; } });

  function setStatus(s) {
    Cloud.status = s;
    const el = $('#sync-dot');
    if (!el) return;
    const auth = s === 'offline' && Cloud.lastErr && Cloud.lastErr.jenis === 'auth';
    const m = { ok: ['good', '● Tersinkron'], saving: ['warn', '● Menyimpan…'], offline: ['bad', auth ? '● Sesi berakhir — klik untuk masuk lagi' : '● Offline — dikirim ulang otomatis'], partial: ['bad', `● ${Cloud.gagal.length} data gagal terkirim — klik`], idle: ['', '● Cloud'] }[s];
    el.className = 'badge ' + m[0]; el.textContent = m[1];
    el.style.cursor = 'pointer'; el.title = 'Klik untuk melihat status penyimpanan';
    el.onclick = infoSync;
  }
  Cloud.setStatus = setStatus;
  /* jendela status penyimpanan: alasan gagal + tombol tindakan (agar masalah bisa diketahui tanpa membuka konsol) */
  function infoSync() {
    const e = Cloud.lastErr, s = Cloud.status;
    const antre = Cloud.antreN;
    /* antrean versi lama milik akun lain di perangkat ini (mis. pernah login dengan akun berbeda) */
    const lain = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith('mu_pending_') && k !== 'mu_pending_' + Cloud.uid) { const n = (JSON.parse(localStorage.getItem(k) || '[]') || []).length; if (n) lain.push(`${App.userName(k.slice(11))}: ${n} data`); } } } catch (x) {}
    const sebab = s === 'ok' ? 'Semua data sudah tersimpan di cloud.' : s === 'saving' ? 'Sedang mengirim data…'
      : s === 'partial' ? 'Sebagian besar data sudah tersimpan, tetapi server menolak data di bawah ini. Data lain tetap jalan normal.'
      : !e ? 'Belum ada keterangan.' : e.jenis === 'net' ? 'Perangkat ini tidak bisa menghubungi server (internet mati / lemah, atau server sedang gangguan). Data aman di perangkat ini dan dikirim otomatis begitu tersambung.'
      : e.jenis === 'auth' ? 'Sesi login di perangkat ini berakhir (mis. laptop lama tertidur). Data aman di perangkat ini; klik Masuk lagi dan isi PIN agar data terkirim.'
      : 'Server menolak data dari perangkat ini.';
    const detail = [e ? `Kode: ${e.kode || '-'} · ${e.pesan}` : '', ...Cloud.gagal.map((g) => `${g.ket}: ${g.kode || ''} ${g.pesan}`)].filter(Boolean).join('\n');
    App.modal('Status penyimpanan cloud', `<p>${esc(sebab)}</p>
      <p class="small muted">Data menunggu dikirim di perangkat ini: <b>${antre}</b>${e ? ` · gagal terakhir ${fmtTglJam(e.t)}` : ''} · versi ${esc(window.MU_VER || '')}</p>
      ${lain.length || Cloud.antreLainN ? `<div class="alert warn">Ada data tertunda milik akun lain di perangkat ini${lain.length ? ` (${esc(lain.join(', '))})` : ''}. Data yang belum ada di server ikut dikirim dari akun ini${Cloud.antreLainN ? ` (${Cloud.antreLainN} data)` : ''}.</div>` : ''}
      ${Cloud.selisihJam && Math.abs(Cloud.selisihJam) > 600000 ? `<div class="alert warn">Jam perangkat ini selisih ${Math.round(Cloud.selisihJam / 60000)} menit dari server — transaksi tercatat di jam / tanggal yang salah.</div>` : ''}
      ${detail ? `<textarea readonly rows="5" style="width:100%;font-size:12px">${esc(detail)}</textarea><p class="small muted">Salin teks di atas bila perlu dikirim ke admin / teknisi.</p>` : ''}`, {
      foot: `${e && e.jenis === 'auth' ? '<button class="btn" id="si-out">Masuk lagi</button>' : ''}<button class="btn primary" id="si-go">Kirim sekarang</button>`,
      onMount: (m, close) => {
        $('#si-go', m).onclick = () => { close(); Cloud.queue(); };
        const o = $('#si-out', m); if (o) o.onclick = () => { close(); Cloud.masukLagi(); };
      },
    });
  }

  /* ---------- realtime ---------- */
  let refreshT = null;
  const AUTO = ['dashboard', 'laporan', 'kas', 'absensi', 'gaji', 'stok', 'pelanggan'];
  /* harga / katalog berubah → layar Kasir & BRILink ikut diperbarui (bila kasir sedang tidak mengetik) */
  let katalogBaru = false;
  const scheduleRefresh = () => {
    clearTimeout(refreshT);
    refreshT = setTimeout(() => {
      const route = App.route();
      const busy = $('.modal-bg') || ['INPUT', 'TEXTAREA', 'SELECT'].includes((document.activeElement || {}).tagName);
      if (busy) { if (katalogBaru) scheduleRefresh(); return; }
      if (AUTO.includes(route) || (katalogBaru && ['pos', 'bank'].includes(route))) App.render();
      katalogBaru = false;
    }, 800);
  };
  /* terima satu baris dari server (realtime atau susulan); true bila ada yang berubah */
  function terima(r) {
    if (!r || !r.collection) return false;
    lihat(r);
    const s = SPEC[r.collection === 'ai_chats' ? 'aiChats' : r.collection];
    if (!s) return false;
    const sig = sigOf({ data: s.clean ? plain(s.clean(r.data)) : r.data, outlet_id: r.outlet_id, user_id: r.user_id });
    if (snap.get(keyOf(r.collection, r.id)) === sig) return false;
    if (r.collection === 'mutasiStok' && !DB.mutasiStok.some((x) => x.id === r.id)) {
      const b = DB.barang.find((x) => x.id === r.data.barangId);
      if (b) b.stok[r.outlet_id] = (b.stok[r.outlet_id] || 0) + Number(r.data.qty || 0);
    }
    if (r.collection === 'users' && r.id === Cloud.uid) r.data.theme = (DB.users.find((u) => u.id === r.id) || {}).theme;
    applyRow(r, true);
    if (['barang', 'produkSP', 'kanal', 'mutasiStok', 'tarif'].includes(r.collection)) katalogBaru = true;
    return true;
  }
  /* Susulan: HP yang layarnya mati / sinyal putus tidak menerima kabar realtime, sehingga harga baru
     tidak sampai ke Kasir. Saat aplikasi dibuka lagi, sinyal kembali, dan tiap 1 menit, ambil semua
     baris yang berubah di server sejak terakhir diterima. */
  let susulJalan = false;
  Cloud.susul = async () => {
    if (!Cloud.uid || !seenAt || susulJalan || document.hidden) return;
    if (Cloud.status !== 'ok' && Cloud.status !== 'partial') return; /* masih ada perubahan lokal yang belum terkirim: tunggu dulu */
    susulJalan = true;
    try {
      const dari = new Date(new Date(seenAt).getTime() - 120000).toISOString();
      const rows = await fetchAll(() => Cloud.sb.from('records').select(COLS).gt('updated_at', dari).order('updated_at').order('id'));
      let n = 0;
      rows.forEach((r) => { if (terima(r)) n++; });
      if (n) scheduleRefresh();
    } catch (e) { console.warn('susulan gagal', e); } finally { susulJalan = false; }
  };
  let subscribed = false;
  function subscribe() {
    if (subscribed) return;
    subscribed = true;
    Cloud.sb.channel('mu-records').on('postgres_changes', { event: '*', schema: 'public', table: 'records' }, (p) => {
      if (p.eventType === 'DELETE') { if (p.old && p.old.collection) removeLocal(p.old.collection, p.old.id); scheduleRefresh(); return; }
      if (terima(p.new)) scheduleRefresh();
    }).subscribe((st) => { if (st === 'SUBSCRIBED') Cloud.susul(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) Cloud.susul(); });
    window.addEventListener('online', () => setTimeout(Cloud.susul, 1500));
    window.addEventListener('focus', () => Cloud.susul());
    setInterval(Cloud.susul, 60000);
  }

  /* ---------- auth ---------- */
  const loadScript = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Gagal memuat ' + src)); document.head.appendChild(s); });
  Cloud.email = (username) => `${String(username).trim().toLowerCase()}@${DOMAIN}`;
  Cloud.init = async () => {
    await loadScript('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2');
    Cloud.sb = window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    const { data } = await Cloud.sb.auth.getSession();
    Cloud.uid = data.session ? data.session.user.id : null;
    return !!data.session;
  };
  Cloud.signIn = async (username, pin) => {
    const { data, error } = await Cloud.sb.auth.signInWithPassword({ email: Cloud.email(username), password: pin });
    if (error) throw new Error(/invalid/i.test(error.message) ? 'Username atau PIN salah' : /banned/i.test(error.message) ? 'Akun dinonaktifkan' : error.message);
    Cloud.uid = data.user.id;
  };
  Cloud.signOut = async () => { await Cloud.sb.auth.signOut(); Cloud.uid = null; App.ss.clear(); };
  /* return: 'ok' | 'bootstrap' | 'noprofile' */
  Cloud.boot = async () => {
    await Cloud.load();
    if (!DB.users.find((u) => u.id === Cloud.uid && u.aktif !== false)) {
      const { data } = await Cloud.sb.rpc('needs_bootstrap');
      return data ? 'bootstrap' : 'noprofile';
    }
    App.ss.set('mu_uid', Cloud.uid);
    subscribe();
    setStatus('ok');
    return 'ok';
  };
  /* owner pertama: buat profil + data master awal (outlet, kanal, tarif, produk, barang) */
  Cloud.bootstrap = async (nama) => {
    const { data: u } = await Cloud.sb.auth.getUser();
    const username = (u.user.email || 'owner@').split('@')[0];
    const t = App.seed(false);
    const { error } = await Cloud.sb.rpc('bootstrap_owner', { p_profile: { nama, username, jabatan: 'Owner', outletId: t.outlets[0].id, gajiHarian: 0, makanHarian: 0, hp: '' } });
    if (error) throw error;
    await Cloud.load();
    DB.outlets = t.outlets; DB.kanal = t.kanal; DB.tarif = t.tarif; DB.produkSP = t.produkSP;
    DB.barang = t.barang.map((b) => ({ ...b, stok: {} }));
    DB.settings = { ...t.settings, demo: false, apiKey: '', aiCloud: false };
    App.ss.set('mu_uid', Cloud.uid);
    await sync();
    subscribe();
  };

  /* ---------- fungsi server ---------- */
  async function invoke(name, body) {
    const { data, error } = await Cloud.sb.functions.invoke(name, { body });
    if (error) { let msg = error.message; try { const j = await error.context.json(); msg = j.error || msg; } catch (x) {} throw new Error(msg); }
    if (data && data.error) throw new Error(data.error);
    return data;
  }
  Cloud.saveUser = async (profile, pin) => {
    const { profile: p } = await invoke('admin-users', { profile, pin });
    const i = DB.users.findIndex((x) => x.id === p.id);
    const keep = i >= 0 ? { theme: DB.users[i].theme } : { theme: 'sage' };
    const row = { collection: 'users', id: p.id, outlet_id: null, user_id: p.id, data: p };
    applyRow(row, true);
    Object.assign(DB.users.find((x) => x.id === p.id), keep);
    return p;
  };
  Cloud.changePin = async (oldPin, newPin) => {
    const me = App.user();
    const { error: e1 } = await Cloud.sb.auth.signInWithPassword({ email: Cloud.email(me.username), password: oldPin });
    if (e1) throw new Error('PIN lama salah');
    const { error } = await Cloud.sb.auth.updateUser({ password: newPin });
    if (error) throw error;
  };
  Cloud.setServerSecret = async (id, data) => { const { error } = await Cloud.sb.rpc('set_server_secret', { p_id: id, p_data: data }); if (error) throw error; };
  Cloud.serverSecretStatus = async () => { const { data } = await Cloud.sb.rpc('server_secret_status'); return Object.fromEntries((data || []).map((r) => [r.id, r.keys || []])); };
  Cloud.h2h = (args) => invoke('h2h-proxy', args);
  Cloud.ai = (body) => invoke('ai-chat', body);
  Cloud.importMaster = async (backup) => {
    ['outlets', 'kanal', 'produkSP', 'pelanggan'].forEach((k) => { if (Array.isArray(backup[k])) backup[k].forEach((x) => { const i = DB[k].findIndex((y) => y.id === x.id); const v = k === 'kanal' && x.api ? { ...x, api: { ...x.api, pin: '', password: '' } } : x; if (i >= 0) DB[k][i] = v; else DB[k].push(v); }); });
    if (backup.tarif) DB.tarif = backup.tarif;
    let n = 0;
    (backup.barang || []).forEach((b) => {
      const i = DB.barang.findIndex((y) => y.id === b.id);
      const cur = i >= 0 ? DB.barang[i].stok || {} : {};
      const nb = { ...b, stok: { ...cur } };
      if (i >= 0) DB.barang[i] = nb; else DB.barang.push(nb);
      Object.entries(b.stok || {}).forEach(([o, q]) => { const d = (q || 0) - (cur[o] || 0); if (d) { nb.stok[o] = q; DB.mutasiStok.push({ id: uid(), barangId: b.id, outletId: o, qty: d, sumber: 'impor stok', waktu: new Date().toISOString(), userId: Cloud.uid }); n++; } });
    });
    App.log('impor data master', `${(backup.barang || []).length} barang, ${(backup.pelanggan || []).length} pelanggan`);
    await sync();
    return n;
  };
})();
