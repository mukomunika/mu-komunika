/* Mode halaman Claude (artifact): data tersimpan di database bersama artifact (capability `db`).
   - Data master: satu dokumen per item  (outlets/<id>, barang/<id>, users/<id>, ...)
   - Data harian: satu dokumen per outlet per hari, item digabung (merge) agar beberapa kasir aman menulis bersamaan
       b_<koleksi>/<outlet>_<YYYY-MM-DD>  { coll, outlet, day, items: { <id>: {...} | null } }
   - Stok: stokBase per outlet + jumlah mutasi sejak tanggal dasar (bukan angka yang ditimpa-timpa)
   - Milik pengguna: counter/<userId>, ai/<userId>, prefs/<userId> */
'use strict';
(() => {
  if (!App.ARTIFACT) return;
  const A = (App.cloud = { on: true, kind: 'artifact', status: 'idle', loadedFrom: null, readOnly: false });
  const LOAD_DAYS = 62;
  const MASTER = ['outlets', 'kanal', 'produkSP', 'barang', 'pelanggan', 'users', 'kasbon', 'bonus', 'gajiBayar', 'supplier'];
  const dayOf = (iso) => dstr(new Date(iso));
  const BUCKET = {
    transaksi: { outlet: (x) => x.outletId, day: (x) => dayOf(x.waktu) },
    pengeluaran: { outlet: (x) => x.outletId, day: (x) => dayOf(x.waktu) },
    mutasiSaldo: { outlet: (x) => x.outletId, day: (x) => dayOf(x.waktu) },
    mutasiStok: { outlet: (x) => x.outletId, day: (x) => dayOf(x.waktu) },
    shifts: { outlet: (x) => x.outletId, day: (x) => dayOf(x.buka) },
    absensi: { outlet: (x) => x.outletId, day: (x) => x.tanggal },
    log: { outlet: () => 'all', day: (x) => dayOf(x.t) },
    beban: { outlet: (x) => x.outletId, day: (x) => dayOf(x.waktu) },
    pembelian: { outlet: (x) => x.outletId, day: (x) => dayOf(x.waktu) },
    resi: { outlet: (x) => x.outletId, day: (x) => dayOf(x.waktu) },
  };
  const CLEAN = {
    barang: (b) => { const { stok, ...r } = b; return r; },
    settings: (s) => ({ ...s, apiKey: '' }),
  };
  const stable = (v) => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map((x) => (x === undefined ? 'null' : stable(x))).join(',') + ']';
    return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
  };
  const plain = (v) => JSON.parse(JSON.stringify(v));
  const safeId = (s) => String(s).replace(/[^A-Za-z0-9_\-.~:@+]/g, '_');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clientId = 'c' + uid();
  const snap = new Map(); /* key -> sig yang sudah ada di server */
  const itemBucket = new Map(); /* key item -> path bucket */
  const known = new Set(); /* bucket yang sudah pasti ada */
  let db = null, user = null;
  let warnedPerm = false, warnedQuota = false;

  /* ---------- baris saat ini dari DB ---------- */
  function rowsNow() {
    const out = new Map();
    for (const c of MASTER) (DB[c] || []).forEach((x) => {
      if (!x || !x.id) return;
      const data = plain(CLEAN[c] ? CLEAN[c](x) : x);
      out.set(`d:${c}/${safeId(x.id)}`, { kind: 'doc', path: `${c}/${safeId(x.id)}`, data, sig: stable(data) });
    });
    for (const s of ['tarif', 'settings']) if (DB[s]) { const data = plain(CLEAN[s] ? CLEAN[s](DB[s]) : DB[s]); out.set(`d:config/${s}`, { kind: 'doc', path: `config/${s}`, data, sig: stable(data) }); }
    for (const [c, f] of Object.entries(BUCKET)) (DB[c] || []).forEach((x) => {
      if (!x || !x.id) return;
      const outlet = safeId(f.outlet(x) || 'all'), day = f.day(x);
      if (!day) return;
      const data = plain(x);
      out.set(`i:${c}:${x.id}`, { kind: 'item', coll: c, id: String(x.id), path: `b_${c}/${outlet}_${day}`, meta: { coll: c, outlet, day }, data, sig: stable(data) });
    });
    const me = App.user();
    if (me) {
      const own = { counter: DB.counter || {}, ai: { messages: (DB.aiChats || {})[me.id] || [] }, prefs: { theme: me.theme || 'sage' } };
      for (const [c, data0] of Object.entries(own)) { const data = plain(data0); out.set(`d:${c}/${safeId(me.id)}`, { kind: 'doc', path: `${c}/${safeId(me.id)}`, data, sig: stable(data) }); }
    }
    return out;
  }

  /* ---------- terapkan data dari server ---------- */
  function applyMaster(c, data) {
    const arr = DB[c] || (DB[c] = []);
    const i = arr.findIndex((x) => x.id === data.id);
    if (c === 'barang') data.stok = i >= 0 ? arr[i].stok : {};
    if (i >= 0) arr[i] = data; else arr.push(data);
  }
  function applyItem(c, id, data) {
    const arr = DB[c] || (DB[c] = []);
    const i = arr.findIndex((x) => x.id === id);
    if (data === null) { if (i >= 0) arr.splice(i, 1); return; }
    if (i >= 0) arr[i] = data; else arr.push(data);
  }
  A.recomputeStok = () => {
    const by = {};
    DB.mutasiStok.forEach((m) => { (by[m.barangId + '|' + m.outletId] = by[m.barangId + '|' + m.outletId] || []).push(m); });
    DB.barang.forEach((b) => {
      b.stok = {};
      DB.outlets.forEach((o) => {
        const base = (b.stokBase || {})[o.id] || { qty: 0, t: '' };
        b.stok[o.id] = (base.qty || 0) + sum((by[b.id + '|' + o.id] || []).filter((m) => m.waktu >= (base.t || '')), (m) => Number(m.qty) || 0);
      });
    });
  };

  let refreshT = null;
  const AUTO = ['dashboard', 'laporan', 'kas', 'absensi', 'gaji', 'stok', 'pelanggan'];
  const scheduleRefresh = () => {
    if (!A.ready) return;
    clearTimeout(refreshT);
    refreshT = setTimeout(() => {
      const busy = $('.modal-bg') || ['INPUT', 'TEXTAREA', 'SELECT'].includes((document.activeElement || {}).tagName);
      if (!busy && $('#view') && App.user() && AUTO.includes(App.route())) App.render();
    }, 800);
  };

  function onMasterSnap(c, qs) {
    let stokDirty = false;
    qs.docChanges().forEach((ch) => {
      const key = `d:${c}/${ch.doc.id}`;
      if (ch.type === 'removed') { if (!ch.doc.metadata.hasPendingWrites) { DB[c] = (DB[c] || []).filter((x) => safeId(x.id) !== ch.doc.id); snap.delete(key); } return; }
      const data = plain(ch.doc.data());
      const sig = stable(CLEAN[c] ? CLEAN[c](data) : data);
      if (snap.get(key) === sig) return;
      if (!ch.doc.metadata.hasPendingWrites) snap.set(key, sig);
      applyMaster(c, data);
      if (c === 'barang') stokDirty = true;
    });
    if (stokDirty) A.recomputeStok();
    scheduleRefresh();
  }
  function onConfigSnap(qs) {
    qs.docChanges().forEach((ch) => {
      const name = ch.doc.id;
      if (ch.type === 'removed') { if (!ch.doc.metadata.hasPendingWrites) snap.delete(`d:config/${name}`); return; }
      if (!['tarif', 'settings'].includes(name)) return;
      const data = plain(ch.doc.data());
      const key = `d:config/${name}`;
      const sig = stable(CLEAN[name] ? CLEAN[name](data) : data);
      if (snap.get(key) === sig) return;
      if (!ch.doc.metadata.hasPendingWrites) snap.set(key, sig);
      DB[name] = name === 'settings' ? { ...DB.settings, ...data, apiKey: '' } : data;
    });
    scheduleRefresh();
  }
  function applyBucketDoc(c, docSnap, fromServer) {
    const d = docSnap.data() || {};
    const path = `b_${c}/${docSnap.id}`;
    if (d.items) known.add(path);
    let stokDirty = false;
    for (const [id, item0] of Object.entries(d.items || {})) {
      const key = `i:${c}:${id}`;
      if (item0 === null) { if (snap.has(key) || (DB[c] || []).some((x) => x.id === id)) { applyItem(c, id, null); snap.delete(key); stokDirty = true; } continue; }
      const item = plain(item0);
      const sig = stable(item);
      itemBucket.set(key, path);
      if (snap.get(key) === sig) continue;
      if (fromServer) snap.set(key, sig);
      applyItem(c, id, item);
      if (c === 'mutasiStok') stokDirty = true;
    }
    return stokDirty;
  }
  function onBucketSnap(c, qs) {
    let stokDirty = false;
    qs.docChanges().forEach((ch) => { if (ch.type !== 'removed' && applyBucketDoc(c, ch.doc, !ch.doc.metadata.hasPendingWrites)) stokDirty = true; });
    if (stokDirty) A.recomputeStok();
    scheduleRefresh();
  }
  function onOwnSnap(c, ds, userId) {
    if (!ds.exists) return;
    const data = plain(ds.data());
    const key = `d:${c}/${safeId(userId)}`;
    const sig = stable(data);
    if (snap.get(key) === sig) return;
    if (!ds.metadata.hasPendingWrites) snap.set(key, sig);
    if (c === 'counter') DB.counter = data;
    else if (c === 'ai') DB.aiChats[userId] = data.messages || [];
    else if (c === 'prefs') { const u = DB.users.find((x) => x.id === userId); if (u && data.theme) { u.theme = data.theme; if (App.user() === u) App.setTheme(u.theme); } }
  }

  /* ---------- muat awal + realtime ---------- */
  function blankDB() {
    const t = App.seed(false);
    return { version: 1, outlets: [], users: [], kanal: [], tarif: t.tarif, produkSP: [], barang: [], transaksi: [], pengeluaran: [], mutasiSaldo: [], shifts: [], mutasiStok: [],
      absensi: [], kasbon: [], bonus: [], gajiBayar: [], pelanggan: [], aiChats: {}, log: [], counter: {}, settings: { ...t.settings, demo: false, apiKey: '' } };
  }
  const subs = [];
  A.init = async () => {
    for (let i = 0; i < 100 && !db; i++) { db = await window.claude.use('db'); if (!db) await sleep(100); }
    if (!db) throw new Error('Database halaman tidak tersedia. Pastikan Anda sudah login ke Claude dan halaman ini sudah dibagikan kepada Anda sebagai Contributor/Editor.');
    user = await window.claude.use('user');
    A.isOwnerViewer = user ? !!(await user.isOwner()) : false;
    const cw = user ? await user.can('data.write') : null;
    A.readOnly = cw === false;
    DB = blankDB();
    const fromDay = addDays(dstr(), -LOAD_DAYS);
    A.loadedFrom = fromDay;
    const waits = [];
    const listen = (q, handler) => new Promise((res) => {
      let first = true;
      const t = setTimeout(() => { if (first) { first = false; A.slow = true; res(); } }, 10000);
      subs.push(q.onSnapshot((s) => { handler(s); if (first && !s.metadata.fromCache) { first = false; clearTimeout(t); res(); } }, (e) => { console.warn('db listener', e); if (first) { first = false; clearTimeout(t); res(); } if (e.code === 'revoked') toast('Akses ke data halaman ini dicabut.', 'bad'); }));
    });
    MASTER.forEach((c) => waits.push(listen(db.collection(c), (s) => onMasterSnap(c, s))));
    waits.push(listen(db.collection('config'), onConfigSnap));
    Object.keys(BUCKET).forEach((c) => waits.push(listen(db.collection('b_' + c).where('day', '>=', fromDay), (s) => onBucketSnap(c, s))));
    await Promise.all(waits);
    /* stok dasar yang lebih lama dari data yang dimuat → ambil mutasi lamanya */
    let minBase = fromDay;
    DB.barang.forEach((b) => Object.values(b.stokBase || {}).forEach((x) => { if (x && x.t && x.t.slice(0, 10) < minBase) minBase = x.t.slice(0, 10); }));
    if (minBase < fromDay) await A.ensureRange(minBase);
    A.recomputeStok();
    A.ready = true;
    setStatus(A.slow ? 'offline' : 'ok');
  };
  A.empty = () => !DB.users.length;

  let ownUnsub = [];
  A.onLogin = (u) => {
    ownUnsub.forEach((f) => f()); ownUnsub = [];
    DB.counter = {};
    ['counter', 'ai', 'prefs'].forEach((c) => ownUnsub.push(db.doc(`${c}/${safeId(u.id)}`).onSnapshot((ds) => onOwnSnap(c, ds, u.id), () => {})));
    if (u.role === 'owner' && !A.readOnly) rebaseStok();
  };
  A.signOut = async () => { ownUnsub.forEach((f) => f()); ownUnsub = []; App.ss.del('mu_uid'); App.ss.del('mu_outlet'); };

  /* rentang lama untuk laporan / gaji */
  A.ensureRange = async (d1) => {
    if (!A.loadedFrom || d1 >= A.loadedFrom) return false;
    let stokDirty = false;
    for (const c of Object.keys(BUCKET)) {
      const qs = await db.collection('b_' + c).where('day', '>=', d1).where('day', '<', A.loadedFrom).get();
      qs.docs.forEach((d) => { if (applyBucketDoc(c, d, true)) stokDirty = true; });
    }
    A.loadedFrom = d1;
    if (stokDirty) A.recomputeStok();
    return true;
  };

  /* owner: perbarui stok dasar tiap ±30 hari agar perhitungan stok tetap ringan */
  function rebaseStok() {
    const today = dstr();
    const t0 = new Date(dayStart(today)).toISOString();
    const limit = addDays(today, -30);
    let n = 0;
    DB.barang.forEach((b) => {
      const base = b.stokBase || {};
      const old = DB.outlets.some((o) => !base[o.id] || !base[o.id].t || base[o.id].t.slice(0, 10) < limit);
      if (!old) return;
      const nb = {};
      DB.outlets.forEach((o) => {
        const todayMut = sum(DB.mutasiStok.filter((m) => m.barangId === b.id && m.outletId === o.id && m.waktu >= t0), (m) => Number(m.qty) || 0);
        nb[o.id] = { qty: (b.stok[o.id] || 0) - todayMut, t: t0 };
      });
      b.stokBase = nb; n++;
    });
    if (n) App.save();
  }

  /* ---------- simpan ---------- */
  let timer = null, syncing = false, again = false;
  A.queue = () => { if (!A.ready) return; clearTimeout(timer); setStatus('saving'); timer = setTimeout(sync, 400); };
  const isPerm = (e) => e && (e.code === 'invalid_argument' || e.code === 'not_granted');

  async function ensureBucket(path, meta) {
    if (known.has(path)) return;
    const ref = db.doc(path);
    for (let i = 0; i < 6; i++) {
      const s = await ref.get();
      if (s.exists && (s.data() || {}).items) { known.add(path); return; }
      const lease = await ref.acquire({ holder: clientId, ttlMs: 8000 });
      if (lease.acquired) {
        const s2 = await ref.get();
        if (!(s2.exists && (s2.data() || {}).items)) await ref.set({ ...meta, items: {} });
        known.add(path);
        return;
      }
      await sleep(800 + Math.random() * 800);
    }
    throw { code: 'unavailable', message: 'bucket sibuk' };
  }

  /* satu panggilan tulis, dengan coba ulang bila kena batas kecepatan / gangguan sementara */
  let paced = 0;
  async function call(fn) {
    for (let i = 0; ; i++) {
      try { const r = await fn(); paced++; if (paced > 15) await sleep(250); return r; }
      catch (e) {
        const code = e && e.code;
        if ((code === 'resource_exhausted' || code === 'unavailable') && i < 8) { setStatus('saving'); await sleep(Math.min(30000, 2000 * 2 ** i) + Math.random() * 1000); continue; }
        throw e;
      }
    }
  }
  /* urutan penting: data inti dulu (karyawan, pengaturan) */
  const PRIORITY = ['d:users/', 'd:config/', 'd:outlets/', 'd:kanal/'];
  const prio = (k) => { const i = PRIORITY.findIndex((p) => k.startsWith(p)); return i < 0 ? 99 : i; };

  async function sync() {
    if (syncing) { again = true; return; }
    syncing = true;
    paced = 0;
    try {
      const now = rowsNow();
      const docs = [], items = new Map(), delDocs = [], delItems = new Map();
      for (const [k, r] of [...now].sort((a, b) => prio(a[0]) - prio(b[0]))) {
        if (snap.get(k) === r.sig) continue;
        if (r.kind === 'doc') docs.push([k, r]);
        else { if (!items.has(r.path)) items.set(r.path, { meta: r.meta, list: [] }); items.get(r.path).list.push([k, r]); }
      }
      for (const k of snap.keys()) {
        if (now.has(k)) continue;
        if (k.startsWith('d:')) { const path = k.slice(2); const c = path.split('/')[0]; if (MASTER.includes(c)) delDocs.push([k, path]); }
        else if (k.startsWith('i:')) { const path = itemBucket.get(k); if (path) { if (!delItems.has(path)) delItems.set(path, []); delItems.get(path).push(k); } }
      }
      for (const [k, r] of docs) {
        try { await call(() => db.doc(r.path).set(r.data)); snap.set(k, r.sig); }
        catch (e) { if (isPerm(e)) { snap.set(k, r.sig); permWarn(); } else if (e.code === 'quota_exceeded') quotaWarn(e); else throw e; }
      }
      for (const [path, g] of items) {
        const patch = {};
        g.list.forEach(([, r]) => (patch[r.id] = r.data));
        try {
          await call(() => ensureBucket(path, g.meta));
          await call(() => db.doc(path).update({ items: patch }));
          g.list.forEach(([k, r]) => { snap.set(k, r.sig); itemBucket.set(k, path); });
        } catch (e) { if (isPerm(e)) { g.list.forEach(([k, r]) => snap.set(k, r.sig)); permWarn(); } else if (e.code === 'quota_exceeded') quotaWarn(e); else throw e; }
      }
      for (const [k, path] of delDocs) { try { await call(() => db.doc(path).delete()); } catch (e) { if (!isPerm(e)) throw e; permWarn(); } snap.delete(k); }
      for (const [path, keys] of delItems) {
        const patch = {}; keys.forEach((k) => (patch[k.split(':').slice(2).join(':')] = null));
        try { await call(() => db.doc(path).update({ items: patch })); } catch (e) { if (!isPerm(e)) throw e; permWarn(); }
        keys.forEach((k) => { snap.delete(k); itemBucket.delete(k); });
      }
      setStatus('ok');
    } catch (e) {
      console.warn('sinkron gagal', e);
      setStatus('offline');
      setTimeout(sync, e && e.code === 'resource_exhausted' ? 20000 : 10000);
    } finally {
      syncing = false;
      if (again) { again = false; sync(); }
    }
  }
  /* tunggu sampai semua perubahan lokal sudah ada di server (maks ±3 menit) */
  const dirty = () => { const now = rowsNow(); for (const [k, r] of now) if (snap.get(k) !== r.sig) return true; return false; };
  A.flush = async () => {
    clearTimeout(timer);
    for (let i = 0; i < 360; i++) {
      if (!syncing) { await sync(); if (A.status === 'ok' && !dirty()) return true; }
      await sleep(500);
    }
    return false;
  };
  function permWarn() { if (!warnedPerm) { warnedPerm = true; toast('Sebagian perubahan tidak tersimpan: akun Claude ini tidak punya izin menulis bagian tersebut (minta owner membagikan halaman sebagai Contributor, atau ubah dari akun owner).', 'bad'); } }
  function quotaWarn(e) { if (!warnedQuota) { warnedQuota = true; toast('Kapasitas database halaman penuh: ' + (e.message || '') + '. Hubungi pengembang untuk arsip data lama.', 'bad'); } }
  window.addEventListener('beforeunload', (e) => { if (A.status === 'saving' || A.status === 'offline') { e.preventDefault(); e.returnValue = ''; } });

  function setStatus(s) {
    A.status = s;
    const el = $('#sync-dot');
    if (!el) return;
    const m = { ok: ['good', '● Tersimpan'], saving: ['warn', '● Menyimpan…'], offline: ['bad', '● Belum tersimpan — dicoba lagi'], idle: ['', '● Claude'] }[s];
    el.className = 'badge ' + m[0]; el.textContent = A.readOnly ? '● Hanya lihat' : m[1];
  }
  A.setStatus = setStatus;

  /* ---------- inisialisasi toko (owner) ---------- */
  A.bootstrap = async (nama, pin, onProgress) => {
    /* aman diulang: koleksi yang sudah ada di database dipakai apa adanya, hanya yang kosong diisi */
    const t = App.seed(false);
    const t0 = new Date().toISOString();
    if (!DB.outlets.length) DB.outlets = t.outlets;
    if (!DB.kanal.length) DB.kanal = t.kanal;
    if (!DB.produkSP.length) DB.produkSP = t.produkSP;
    if (!DB.barang.length) DB.barang = t.barang.map((b) => { const { stok, ...r } = b; return { ...r, stokBase: Object.fromEntries(DB.outlets.map((o) => [o.id, { qty: 0, t: t0 }])), stok: {} }; });
    if (!snap.has('d:config/tarif')) DB.tarif = t.tarif;
    if (!snap.has('d:config/settings')) DB.settings = { ...t.settings, demo: false, apiKey: '' };
    if (!DB.users.length) DB.users = t.users.map((u) => { const { pin: _p, ...r } = u; return r; });
    const owner = DB.users.find((u) => u.role === 'owner');
    owner.nama = nama;
    await App.setUserPin(owner, pin);
    const total = rowsNow().size;
    const iv = setInterval(() => onProgress && onProgress(Math.min(99, Math.round((snap.size / total) * 100))), 300);
    let ok = false;
    try { ok = await A.flush(); } finally { clearInterval(iv); }
    if (!ok) throw new Error('Sebagian data belum tersimpan. Biarkan halaman tetap terbuka beberapa saat, lalu klik Mulai lagi (data yang sudah tersimpan tidak akan dobel).');
    return owner;
  };

  /* ---------- AI bawaan Claude ---------- */
  A.ai = async ({ system, messages }) => {
    const sample = await window.claude.use('sample');
    if (!sample) throw new Error('AI tidak tersedia di tampilan ini');
    const hist = messages.slice(-12).map((m) => `${m.role === 'user' ? 'Pengguna' : 'Asisten'}: ${m.content}`).join('\n\n');
    const r = await sample(`${system}\n\nRIWAYAT PERCAKAPAN:\n${hist}\n\nJawab pesan terakhir Pengguna.`, { modelTier: 'default', cache: false });
    return { text: r.text };
  };
  A.h2h = async () => { throw new Error('Mode Terhubung ke server pulsa tidak tersedia di halaman Claude. Gunakan mode Manual.'); };

  /* ---------- impor data master dari backup versi lokal ---------- */
  A.importMaster = async (backup) => {
    const t0 = new Date().toISOString();
    ['outlets', 'kanal', 'produkSP', 'pelanggan'].forEach((k) => { if (Array.isArray(backup[k])) backup[k].forEach((x) => { const i = DB[k].findIndex((y) => y.id === x.id); if (i >= 0) DB[k][i] = x; else DB[k].push(x); }); });
    if (backup.tarif) DB.tarif = backup.tarif;
    (backup.barang || []).forEach((b) => {
      const { stok, ...r } = b;
      const nb = { ...r, stokBase: Object.fromEntries(Object.entries(stok || {}).map(([o, q]) => [o, { qty: q || 0, t: t0 }])) };
      const i = DB.barang.findIndex((y) => y.id === b.id);
      if (i >= 0) DB.barang[i] = { ...nb, stok: {} }; else DB.barang.push({ ...nb, stok: {} });
    });
    A.recomputeStok();
    App.log('impor data master', `${(backup.barang || []).length} barang, ${(backup.pelanggan || []).length} pelanggan`);
    await A.flush();
    return (backup.barang || []).length;
  };
})();
