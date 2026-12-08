/* ScanResi — aplikasi mandiri untuk scan & lacak resi marketplace (J&T Express, Shopee Express / SPX).
   Alur: Scan Siap Kirim → "Siap Di-Pick Up" → (kurir scan / pelacakan otomatis) "Dalam Perjalanan"
         → "Diterima Pembeli" | "Proses Retur" → Scan Retur → "Retur Diterima Toko".
   Penyimpanan: mode lokal (localStorage) atau mode cloud (Supabase milik ScanResi sendiri, realtime multi-perangkat). */
'use strict';
(() => {
  const CFG = window.SR_CONFIG || {};
  const CLOUD = !!(CFG.supabaseUrl && CFG.supabaseAnonKey);
  const NAMA_APP = CFG.namaToko || 'ScanResi';

  /* ================= utilitas ================= */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const pad = (n) => String(n).padStart(2, '0');
  const dstr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const tstr = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const fmtTgl = (iso) => { const d = new Date(iso); return isNaN(d) ? '-' : `${pad(d.getDate())} ${BLN[d.getMonth()]} ${d.getFullYear()}`; };
  const fmtJam = (iso) => { const d = new Date(iso); return isNaN(d) ? '-' : `${fmtTgl(iso)} ${tstr(d)}`; };
  const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return dstr(d); };
  const nowIso = () => new Date().toISOString();
  const num = (s) => { const v = Number(String(s ?? '').replace(/[^\d]/g, '')); return isNaN(v) ? 0 : v; };
  const umurHari = (iso) => (iso ? (Date.now() - new Date(iso).getTime()) / 86400000 : 0);
  const LS = {
    get: (k, d = null) => { try { const v = localStorage.getItem('sr_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: (k, v) => { try { localStorage.setItem('sr_' + k, JSON.stringify(v)); } catch (e) { toast('Penyimpanan perangkat penuh. Ekspor backup lalu hapus data lama.', 'bad'); } },
    del: (k) => { try { localStorage.removeItem('sr_' + k); } catch (e) {} },
  };
  const route = () => (location.hash.replace(/^#\/?/, '') || 'lacak').split('?')[0];
  const go = (r) => { location.hash = '#' + r; };

  /* ================= ikon ================= */
  const P = {
    send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    truck: '<path d="M1 3h15v13H1zM16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
    box: '<path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    barcode: '<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8v8M10 8v8M13 8v8M17 8v8"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4L21 8"/><path d="M21 3v5h-5"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    search: '<circle cx="11" cy="11" r="7.5"/><path d="m21 21-4.3-4.3"/>',
    cloud: '<path d="M18 10h-1.3A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
    device: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    ext: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3"/>',
  };
  const ic = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || P.box}</svg>`;

  /* ================= UI dasar ================= */
  function toast(msg, type = '') {
    const el = document.createElement('div');
    el.className = 'toast ' + type; el.textContent = msg;
    $('#toast-root').appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }
  const modal = (title, body, { wide = false, foot = '', onMount } = {}) => {
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-label="${esc(title)}"><div class="modal-h"><h3>${esc(title)}</h3><button class="x" aria-label="Tutup">×</button></div><div class="modal-b">${body}</div>${foot ? `<div class="modal-f">${foot}</div>` : ''}</div>`;
    $('#modal-root').appendChild(bg);
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
    document.addEventListener('keydown', onKey);
    $('.x', bg).onclick = close;
    bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
    const m = $('.modal', bg);
    if (onMount) onMount(m, close);
    return { el: m, close };
  };
  const ask = (msg, { ok = 'Ya', danger = false } = {}) => new Promise((res) => {
    modal('Konfirmasi', `<p>${esc(msg)}</p>`, {
      foot: `<button class="btn" data-n>Batal</button><button class="btn ${danger ? 'danger-fill' : 'primary'}" data-y>${esc(ok)}</button>`,
      onMount: (m, close) => { $('[data-n]', m).onclick = () => { close(); res(false); }; $('[data-y]', m).onclick = () => { close(); res(true); }; },
    });
  });
  const unduh = (nama, isi, mime) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([isi], { type: mime })); a.download = nama; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
  const csv = (nama, rows) => unduh(nama, '﻿' + rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n'), 'text/csv;charset=utf-8');

  /* ================= konstanta bisnis ================= */
  const KURIR = {
    jnt: { nama: 'J&T Express', short: 'J&T', warna: '#E11D2E', api: 'jnt' },
    spx: { nama: 'Shopee Express', short: 'SPX', warna: '#F05A28', api: 'spx' },
    lain: { nama: 'Ekspedisi lain', short: 'Lain', warna: '#64748B', api: '' },
  };
  const MP = { shopee: 'Shopee', tiktok: 'TikTok Shop', tokopedia: 'Tokopedia', lazada: 'Lazada', lain: 'Lainnya' };
  const STATUS = {
    siap: { nama: 'Siap Di-Pick Up', ic: 'box', tone: 'siap' },
    jalan: { nama: 'Dalam Perjalanan', ic: 'truck', tone: 'jalan' },
    terkirim: { nama: 'Diterima Pembeli', ic: 'check', tone: 'ok' },
    retur: { nama: 'Proses Retur', ic: 'undo', tone: 'retur' },
    returOk: { nama: 'Retur Diterima Toko', ic: 'shield', tone: 'returok' },
    hilang: { nama: 'Hilang / Klaim', ic: 'alert', tone: 'bad' },
  };
  const AKTIF = ['siap', 'jalan', 'retur'];
  const DEF = { mode: 'direct', key: '', proxyUrl: '', interval: 60, macetHari: 4, pickupHari: 2, returHari: 7, mpDefault: 'shopee' };

  /* ================= penyimpanan (lokal / cloud) ================= */
  const Store = {
    rows: [], settings: { ...DEF }, sb: null, user: null, status: 'ok', lastSeen: '',
    listeners: [],
  };
  const changed = () => Store.listeners.forEach((f) => f());
  const operator = () => (CLOUD ? (Store.user && (Store.user.user_metadata?.nama || (Store.user.email || '').split('@')[0])) : LS.get('operator', '')) || 'Operator';

  /* ---- lokal ---- */
  const local = {
    load() { Store.rows = LS.get('resi', []); Store.settings = { ...DEF, ...LS.get('settings', {}) }; },
    persist() { LS.set('resi', Store.rows); },
  };

  /* ---- cloud (Supabase milik ScanResi) ---- */
  const pending = new Map(); /* id → row (belum terkirim) */
  const hapusPending = new Set();
  let flushT = null, flushing = false;
  const toDb = (r) => ({ id: r.id, no: r.no, status: r.status, waktu: r.waktu, data: r });
  const setSync = (s) => {
    Store.status = s;
    const m = { ok: ['ok', 'Tersinkron'], saving: ['saving', 'Menyimpan…'], offline: ['off', 'Offline · dikirim ulang otomatis'] }[s];
    $$('#sync, #sync-m').forEach((el) => { el.className = 'sync ' + m[0]; el.innerHTML = `<i></i>${el.id === 'sync' ? m[1] : ''}`; el.title = m[1]; });
  };
  const cloud = {
    async loadLib() {
      await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'; s.onload = res; s.onerror = () => rej(new Error('Gagal memuat pustaka cloud')); document.head.appendChild(s); });
      Store.sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
      const { data } = await Store.sb.auth.getSession();
      Store.user = data.session ? data.session.user : null;
    },
    async fetchAll(build) {
      const all = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await build().range(from, from + 999);
        if (error) throw error;
        all.push(...data);
        if (data.length < 1000) break;
      }
      return all;
    },
    seen(r) { if (r.updated_at && r.updated_at > Store.lastSeen) Store.lastSeen = r.updated_at; },
    async load() {
      const dari = new Date(Date.now() - (CFG.muatHari || 90) * 86400000).toISOString();
      const [a, b, st] = await Promise.all([
        cloud.fetchAll(() => Store.sb.from('resi').select('id,data,updated_at').gte('waktu', dari).order('waktu', { ascending: false })),
        cloud.fetchAll(() => Store.sb.from('resi').select('id,data,updated_at').lt('waktu', dari).in('status', AKTIF)),
        Store.sb.from('app_settings').select('data').eq('id', 'main').maybeSingle(),
      ]);
      const map = new Map();
      [...a, ...b].forEach((r) => { cloud.seen(r); map.set(r.id, r.data); });
      Store.rows = [...map.values()].sort((x, y) => String(y.waktu).localeCompare(String(x.waktu)));
      Store.settings = { ...DEF, ...((st.data && st.data.data) || {}) };
      /* perubahan dari sesi sebelumnya yang belum terkirim */
      LS.get('pending', []).forEach((r) => { const i = Store.rows.findIndex((x) => x.id === r.id); if (i >= 0) Store.rows[i] = r; else Store.rows.unshift(r); pending.set(r.id, r); });
      if (pending.size) cloud.queue();
    },
    queue() { clearTimeout(flushT); setSync('saving'); flushT = setTimeout(cloud.flush, 350); },
    async flush() {
      if (flushing) return cloud.queue();
      flushing = true;
      const batch = [...pending.values()];
      const dels = [...hapusPending];
      try {
        if (batch.length) {
          const { error } = await Store.sb.from('resi').upsert(batch.map(toDb));
          if (error && error.code === '23505') { for (const r of batch) await cloud.simpanSatu(r); }
          else if (error) throw error;
          else batch.forEach((r) => { if (pending.get(r.id) === r) pending.delete(r.id); });
        }
        for (const id of dels) { const { error } = await Store.sb.from('resi').delete().eq('id', id); if (error) throw error; hapusPending.delete(id); }
        LS.set('pending', [...pending.values()]);
        setSync(pending.size ? 'saving' : 'ok');
        if (pending.size) cloud.queue();
      } catch (e) {
        console.warn('sinkron gagal', e);
        LS.set('pending', [...pending.values()]);
        setSync('offline');
        setTimeout(cloud.queue, 15000);
      } finally { flushing = false; }
    },
    /* satu baris; bila nomor resi sudah ada (discan perangkat lain bersamaan) → pakai data server & beri tahu DOUBLE */
    async simpanSatu(r) {
      const { error } = await Store.sb.from('resi').upsert(toDb(r));
      if (!error) { pending.delete(r.id); return; }
      if (error.code !== '23505') throw error;
      pending.delete(r.id);
      const { data } = await Store.sb.from('resi').select('id,data').eq('no', r.no).maybeSingle();
      Store.rows = Store.rows.filter((x) => x.id !== r.id);
      if (data) { const i = Store.rows.findIndex((x) => x.id === data.id); if (i >= 0) Store.rows[i] = data.data; else Store.rows.unshift(data.data); }
      notif('dobel', 'PAKET DOUBLE!', `${r.no} ternyata sudah discan di perangkat lain${data ? ' oleh ' + (data.data.oleh || '-') : ''}`);
      changed();
    },
    terima(row) {
      if (!row || !row.data) return false;
      cloud.seen(row);
      if (pending.has(row.id)) return false;
      const i = Store.rows.findIndex((x) => x.id === row.id);
      if (i >= 0) { if (JSON.stringify(Store.rows[i]) === JSON.stringify(row.data)) return false; Store.rows[i] = row.data; }
      else Store.rows.unshift(row.data);
      return true;
    },
    subscribe() {
      Store.sb.channel('sr-resi')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'resi' }, (p) => {
          if (p.eventType === 'DELETE') { Store.rows = Store.rows.filter((x) => x.id !== (p.old || {}).id); return changed(); }
          if (cloud.terima(p.new)) changed();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, (p) => { if (p.new && p.new.data) { Store.settings = { ...DEF, ...p.new.data }; } })
        .subscribe();
      /* susulan saat HP dibuka lagi / sinyal kembali */
      const susul = async () => {
        if (document.hidden || !Store.lastSeen || Store.status !== 'ok') return;
        try {
          const dari = new Date(new Date(Store.lastSeen).getTime() - 60000).toISOString();
          const rows = await cloud.fetchAll(() => Store.sb.from('resi').select('id,data,updated_at').gt('updated_at', dari));
          if (rows.filter((r) => cloud.terima(r)).length) changed();
        } catch (e) {}
      };
      document.addEventListener('visibilitychange', susul);
      window.addEventListener('online', () => { cloud.queue(); setTimeout(susul, 1500); });
      setInterval(susul, 60000);
    },
  };

  const Data = {
    list: () => Store.rows,
    find: (no) => Store.rows.find((r) => r.no === no),
    save(r) {
      r.updatedAt = nowIso();
      if (!Store.rows.includes(r)) Store.rows.unshift(r);
      if (CLOUD) { pending.set(r.id, r); cloud.queue(); } else local.persist();
    },
    saveMany(arr) { arr.forEach((r) => { r.updatedAt = nowIso(); if (CLOUD) pending.set(r.id, r); }); if (CLOUD) cloud.queue(); else local.persist(); },
    remove(id) {
      Store.rows = Store.rows.filter((x) => x.id !== id);
      if (CLOUD) { pending.delete(id); hapusPending.add(id); cloud.queue(); } else local.persist();
    },
    async saveSettings(s) {
      Store.settings = { ...DEF, ...s };
      if (CLOUD) { const { error } = await Store.sb.from('app_settings').upsert({ id: 'main', data: Store.settings }); if (error) throw error; }
      else LS.set('settings', Store.settings);
    },
  };
  window.addEventListener('beforeunload', (e) => { if (CLOUD && pending.size) { e.preventDefault(); e.returnValue = ''; } });

  /* ================= logika resi ================= */
  const cfg = () => Store.settings;
  const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const pecah = (txt) => [...new Set(String(txt || '').split(/[\s,;|]+/).map(norm).filter((x) => x.length >= 8))];
  const tebakKurir = (no) => {
    if (/^SPX/.test(no) || /^ID\d{10,}[A-Z]?$/.test(no)) return 'spx';
    if (/^(JP|JX|JO|JD|JB|JT|JZ)\d/.test(no) || /^\d{12}$/.test(no)) return 'jnt';
    return null;
  };
  const addLog = (r, aksi) => { r.log = r.log || []; r.log.unshift({ t: nowIso(), aksi, oleh: operator() }); if (r.log.length > 30) r.log.length = 30; };
  const setStatus = (r, st, aksi) => {
    if (r.status === st) return false;
    r.status = st;
    const t = nowIso();
    if (st === 'jalan' && !r.jalanAt) r.jalanAt = t;
    if (st === 'terkirim') r.terkirimAt = r.terkirimAt || t;
    if (st === 'retur') r.returAt = r.returAt || t;
    if (st === 'returOk') r.returOkAt = r.returOkAt || t;
    addLog(r, aksi || 'Status → ' + STATUS[st].nama);
    return true;
  };
  /* paket yang perlu dicek (indikasi hilang / macet) */
  const alertOf = (r) => {
    const c = cfg();
    if (r.status === 'hilang') return 'Ditandai hilang / klaim';
    if (r.tanpaKirim) return 'Retur masuk tanpa data kirim';
    if (r.status === 'siap' && umurHari(r.waktu) >= c.pickupHari) return `Belum di-pick up ${Math.floor(umurHari(r.waktu))} hari`;
    if (r.status === 'jalan') {
      const last = (r.cek && r.cek.lastAt) || r.jalanAt || r.waktu;
      if (umurHari(last) >= c.macetHari) return `Tidak ada pergerakan ${Math.floor(umurHari(last))} hari`;
      if (/hilang|lost|rusak|damage|gagal kirim|failed/i.test((r.cek && r.cek.desc) || '')) return 'Ekspedisi melaporkan masalah';
    }
    if (r.status === 'retur') {
      if (r.cek && r.cek.returSampai) return 'Ekspedisi: retur sudah sampai, tapi BELUM discan di toko';
      if (umurHari(r.returAt) >= c.returHari) return `Retur belum kembali ${Math.floor(umurHari(r.returAt))} hari`;
    }
    return '';
  };

  /* ================= notifikasi: suara + getar + kartu ================= */
  let actx = null;
  const nada = (pola) => {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      let t = actx.currentTime;
      pola.forEach(([f, d, type = 'sine', gap = 0.05]) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = type; o.frequency.value = f; o.connect(g); g.connect(actx.destination);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.start(t); o.stop(t + d + 0.02); t += d + gap;
      });
    } catch (e) {}
  };
  const getar = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  const BUNYI = {
    ok: () => { nada([[880, 0.09], [1320, 0.14]]); getar(60); },
    retur: () => { nada([[660, 0.1], [990, 0.1], [1320, 0.16]]); getar([50, 40, 50]); },
    dobel: () => { nada([[220, 0.16, 'square'], [180, 0.16, 'square'], [220, 0.28, 'square']]); getar([200, 80, 200, 80, 300]); },
    warn: () => { nada([[520, 0.14, 'triangle'], [390, 0.22, 'triangle']]); getar([120, 60, 120]); },
    gagal: () => { nada([[160, 0.35, 'sawtooth']]); getar(400); },
  };
  const notif = (jenis, judul, isi) => {
    if (LS.get('suara', true)) BUNYI[jenis] && BUNYI[jenis]();
    const root = $('#toast-root');
    const el = document.createElement('div');
    el.className = 'nf nf-' + jenis;
    const sym = { ok: '✓', retur: '↩', dobel: '!!', warn: '?', gagal: '✕' }[jenis] || '•';
    el.innerHTML = `<span class="nf-ic">${sym}</span><div><b>${esc(judul)}</b><span>${esc(isi || '')}</span></div>`;
    root.appendChild(el);
    const ada = $$('.nf', root);
    while (ada.length > 3) root.removeChild(ada.shift());
    const lama = jenis === 'dobel' ? 4800 : 2800;
    setTimeout(() => el.classList.add('out'), lama);
    setTimeout(() => el.remove(), lama + 400);
  };

  /* ================= API pelacakan (format Binderbyte) ================= */
  const olahJawaban = (j) => {
    const d = (j && j.data) || {};
    const s = d.summary || {};
    const hist = (d.history || []).map((h) => ({ date: h.date || '', desc: h.desc || h.description || '', loc: h.location || '' })).filter((h) => h.desc);
    hist.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const last = hist[0] || null;
    const teks = [s.status || '', last ? last.desc : ''].join(' ').toLowerCase();
    const semua = hist.map((h) => h.desc.toLowerCase()).join(' | ');
    let st = null;
    if (/retur|return|dikembalikan|kembali ke pengirim/.test(teks) || /retur|return to sender|dikembalikan ke pengirim/.test(semua)) st = 'retur';
    else if (/delivered|terkirim|diterima oleh|telah diterima|sudah diterima|paket diterima|received by/.test(teks)) st = 'terkirim';
    else if (hist.length) {
      const prePickup = hist.every((h) => /manifest|order (dibuat|created)|pesanan dibuat|menunggu (pick ?up|penjemputan)|data (diterima|dikirim) ke|shipment info|label/i.test(h.desc));
      st = prePickup ? 'siap' : 'jalan';
    }
    const returSampai = st === 'retur' && /(retur|return).*(diterima|delivered|sampai|selesai)|(diterima|delivered).*(pengirim|sender|shipper)/.test(teks);
    const tgl = last && last.date ? new Date(String(last.date).replace(' ', 'T')) : null;
    return {
      st, returSampai, desc: last ? last.desc : s.status || '',
      lastAt: tgl && !isNaN(tgl) ? tgl.toISOString() : null, lokasi: last ? last.loc : '',
      penerima: (d.detail && d.detail.receiver) || '', tujuan: (d.detail && d.detail.destination) || '',
      history: hist.slice(0, 40),
    };
  };
  const apiSiap = () => cfg().mode === 'proxy' ? (CLOUD || !!cfg().proxyUrl) : !!cfg().key;
  const panggilApi = async (r) => {
    const c = cfg();
    const k = KURIR[r.kurir] || KURIR.lain;
    if (!k.api) throw new Error('Ekspedisi ini tidak didukung pelacakan otomatis');
    if (c.mode === 'proxy') {
      if (CLOUD && !c.proxyUrl) {
        const { data, error } = await Store.sb.functions.invoke('resi-track', { body: { courier: k.api, awb: r.no } });
        if (error) throw new Error(error.message || 'Server pelacakan gagal');
        if (data && data.error) throw new Error(data.error);
        return data;
      }
      if (!c.proxyUrl) throw new Error('URL server pelacakan belum diisi');
      return (await fetch(`${c.proxyUrl}${c.proxyUrl.includes('?') ? '&' : '?'}courier=${k.api}&awb=${encodeURIComponent(r.no)}`)).json();
    }
    if (!c.key) throw new Error('API key pelacakan belum diisi (menu Pengaturan)');
    return (await fetch(`https://api.binderbyte.com/v1/track?api_key=${encodeURIComponent(c.key)}&courier=${k.api}&awb=${encodeURIComponent(r.no)}`)).json();
  };
  const lacak = async (r) => {
    const j = await panggilApi(r);
    if (!j || (j.status && Number(j.status) !== 200)) {
      r.cek = { ...(r.cek || {}), at: nowIso(), err: (j && j.message) || 'Resi belum ditemukan di ekspedisi' };
      return null;
    }
    const h = olahJawaban(j);
    const lama = r.status;
    r.cek = { at: nowIso(), err: '', desc: h.desc, lastAt: h.lastAt, lokasi: h.lokasi, penerima: h.penerima, tujuan: h.tujuan, returSampai: h.returSampai, history: h.history };
    if (h.st && r.status !== 'returOk' && r.status !== 'hilang') {
      const urut = ['siap', 'jalan', 'terkirim', 'retur'];
      if (h.st === 'retur' || urut.indexOf(h.st) > urut.indexOf(r.status)) setStatus(r, h.st, 'Pelacakan: ' + STATUS[h.st].nama);
    }
    return lama !== r.status ? r.status : null;
  };
  let berjalan = false;
  const lacakBanyak = async (arr, { diam = false, onProgress } = {}) => {
    if (berjalan) { if (!diam) toast('Pelacakan sedang berjalan…'); return null; }
    berjalan = true;
    let i = 0, n = 0, gagal = 0, err = '';
    const ubah = { terkirim: 0, jalan: 0, retur: 0 };
    const kerja = async () => {
      while (i < arr.length) {
        const r = arr[i++];
        try { const s = await lacak(r); if (s) { n++; if (ubah[s] !== undefined) ubah[s]++; } }
        catch (e) { gagal++; err = e.message; if (/api key|server|belum diisi/i.test(err)) i = arr.length; }
        onProgress && onProgress(Math.min(i, arr.length), arr.length);
      }
    };
    try { await Promise.all([kerja(), kerja(), kerja()]); } finally { berjalan = false; }
    Data.saveMany(arr);
    if (!diam || n) {
      if (gagal && gagal >= arr.length) notif('gagal', 'Pelacakan gagal', err);
      else notif(n ? 'ok' : 'warn', `Pelacakan selesai: ${arr.length} resi`, n ? `${ubah.jalan} dalam perjalanan · ${ubah.terkirim} diterima · ${ubah.retur} retur` : 'Belum ada perubahan status' + (gagal ? ` · ${gagal} gagal` : ''));
    }
    return { n, gagal };
  };
  /* pelacakan otomatis berkala — waktu cek tersimpan per resi (ikut sinkron) agar perangkat lain tidak mengulang */
  const autoLacak = async () => {
    if (!booted || document.hidden || !apiSiap()) return;
    const batas = Date.now() - Math.max(15, cfg().interval) * 60000;
    const due = Data.list().filter((r) => AKTIF.includes(r.status) && KURIR[r.kurir] && KURIR[r.kurir].api && (!r.cek || !r.cek.at || new Date(r.cek.at).getTime() < batas)).slice(0, 60);
    if (!due.length) return;
    const h = await lacakBanyak(due, { diam: true });
    if (h && h.n) changed();
  };

  /* ================= proses scan ================= */
  const scanKirim = (raw, { kurir, mp }) => {
    const no = norm(raw);
    if (no.length < 8) return { jenis: 'gagal', judul: 'Nomor resi tidak valid', isi: raw || '(kosong)' };
    const ada = Data.find(no);
    if (ada) {
      ada.dobel = (ada.dobel || 0) + 1; addLog(ada, 'Scan ganda (siap kirim)'); Data.save(ada);
      return { jenis: 'dobel', judul: 'PAKET DOUBLE!', isi: `${no} sudah discan ${fmtJam(ada.waktu)} oleh ${ada.oleh || '-'} · ${STATUS[ada.status].nama}`, r: ada };
    }
    const k = kurir === 'auto' ? tebakKurir(no) || 'lain' : kurir;
    const r = { id: uid(), no, kurir: k, mp, status: 'siap', waktu: nowIso(), oleh: operator(), log: [] };
    addLog(r, 'Scan siap kirim');
    Data.save(r);
    return { jenis: 'ok', judul: 'Scan berhasil · Siap Di-Pick Up', isi: `${no} · ${KURIR[k].nama}`, r };
  };
  const scanRetur = (raw, { kurir }) => {
    const no = norm(raw);
    if (no.length < 8) return { jenis: 'gagal', judul: 'Nomor resi tidak valid', isi: raw || '(kosong)' };
    const ada = Data.find(no);
    if (ada && ada.status === 'returOk') {
      ada.dobel = (ada.dobel || 0) + 1; addLog(ada, 'Scan retur ganda'); Data.save(ada);
      return { jenis: 'dobel', judul: 'RETUR DOUBLE!', isi: `${no} sudah discan retur ${fmtJam(ada.returOkAt)} oleh ${ada.returOleh || '-'}`, r: ada };
    }
    if (ada) {
      const sebelum = ada.status;
      setStatus(ada, 'returOk', 'Scan retur diterima toko'); ada.returOleh = operator();
      Data.save(ada);
      const cat = sebelum === 'terkirim' ? ' (sebelumnya tercatat DITERIMA pembeli)' : sebelum === 'siap' ? ' (belum sempat di-pick up)' : '';
      return { jenis: 'retur', judul: 'Retur berhasil diterima', isi: `${no} kembali ke toko${cat}`, r: ada };
    }
    const k = kurir === 'auto' ? tebakKurir(no) || 'lain' : kurir;
    const r = { id: uid(), no, kurir: k, mp: cfg().mpDefault, status: 'returOk', waktu: nowIso(), oleh: operator(), returOkAt: nowIso(), returOleh: operator(), tanpaKirim: true, log: [] };
    addLog(r, 'Scan retur (tidak ada data kirim)');
    Data.save(r);
    return { jenis: 'warn', judul: 'Retur tercatat — resi tidak ada di data kirim', isi: `${no} · cek manual asal paket ini`, r };
  };

  /* ================= kamera ================= */
  const loadScript = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Gagal memuat pemindai')); document.head.appendChild(s); });
  const Kamera = { stop: () => {} };
  const bukaKamera = async (box, onCode) => {
    Kamera.stop();
    box.innerHTML = '<div class="cam-msg">Membuka kamera…</div>';
    const id = 'cam-' + uid();
    try {
      if ('BarcodeDetector' in window) {
        const fmt = await window.BarcodeDetector.getSupportedFormats();
        const det = new window.BarcodeDetector({ formats: fmt.filter((f) => ['code_128', 'code_39', 'code_93', 'qr_code', 'ean_13', 'itf', 'codabar', 'data_matrix', 'pdf417'].includes(f)) });
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
        box.innerHTML = `<video id="${id}" playsinline muted></video><div class="cam-line"></div>`;
        const v = $('#' + id); v.srcObject = stream; await v.play();
        let hidup = true;
        const loop = async () => { if (!hidup) return; try { const hs = await det.detect(v); if (hs[0]) onCode(hs[0].rawValue); } catch (e) {} setTimeout(loop, 180); };
        loop();
        Kamera.stop = () => { hidup = false; stream.getTracks().forEach((t) => t.stop()); box.innerHTML = ''; Kamera.stop = () => {}; };
        return;
      }
      if (!window.Html5Qrcode) await loadScript('https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js');
      box.innerHTML = `<div id="${id}"></div>`;
      const q = new window.Html5Qrcode(id);
      await q.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 280, height: 120 } }, (t) => onCode(t), () => {});
      Kamera.stop = () => { q.stop().catch(() => {}).finally(() => { box.innerHTML = ''; }); Kamera.stop = () => {}; };
    } catch (e) {
      box.innerHTML = `<div class="cam-msg bad">Kamera tidak bisa dibuka: ${esc(e.message || e.name)}.<br>Pakai mesin scanner atau ketik manual.</div>`;
    }
  };
  /* mesin scanner (keyboard wedge) saat fokus tidak di kolom isian */
  let scanHandler = null;
  const pasangScanner = (fn) => {
    lepasScanner();
    let buf = '', last = 0;
    scanHandler = (e) => {
      const t = e.target;
      if ((t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) || $('.modal-bg') || e.ctrlKey || e.altKey || e.metaKey) { buf = ''; return; }
      const now = Date.now(); if (now - last > 80) buf = ''; last = now;
      if (e.key === 'Enter') { const c = buf; buf = ''; if (c.length >= 6) { e.preventDefault(); fn(c); } return; }
      if (e.key.length === 1) buf += e.key;
    };
    document.addEventListener('keydown', scanHandler);
  };
  const lepasScanner = () => { if (scanHandler) document.removeEventListener('keydown', scanHandler); scanHandler = null; };

  /* ================= tampilan bersama ================= */
  const badgeStatus = (st) => `<span class="st st-${STATUS[st].tone}">${ic(STATUS[st].ic, 13)} ${STATUS[st].nama}</span>`;
  const badgeKurir = (k) => { const x = KURIR[k] || KURIR.lain; return `<span class="kurir" style="--k:${x.warna}">${esc(x.short)}</span>`; };
  const opt = (obj, val, extra = '') => extra + Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k === val ? 'selected' : ''}>${esc(v.nama || v)}</option>`).join('');
  const hariIniKirim = () => Data.list().filter((r) => !r.tanpaKirim && dstr(new Date(r.waktu)) === dstr()).length;
  const hariIniRetur = () => Data.list().filter((r) => r.returOkAt && dstr(new Date(r.returOkAt)) === dstr()).length;

  const NAV = [
    ['lacak', 'truck', 'Pelacakan'],
    ['kirim', 'send', 'Scan Kirim'],
    ['retur', 'undo', 'Scan Retur'],
    ['pengaturan', 'settings', 'Pengaturan'],
  ];
  const shell = () => {
    $('#app').innerHTML = `<div class="shell">
      <aside class="side">
        <div class="brand"><img src="icon.svg" alt=""><div><b>${esc(NAMA_APP)}</b><span>Pelacakan Resi Marketplace</span></div></div>
        <nav class="nav">${NAV.map(([id, i, n]) => `<a href="#${id}" data-nav="${id}" class="n-${id}">${ic(i, 19)}<span>${n}</span></a>`).join('')}</nav>
        <div class="side-foot">
          <div class="who">${ic(CLOUD ? 'cloud' : 'device', 16)}<div><b>${esc(operator())}</b><span>${CLOUD ? 'Mode cloud · multi-perangkat' : 'Mode lokal · perangkat ini'}</span></div></div>
          ${CLOUD ? `<span class="sync ok" id="sync"><i></i>Tersinkron</span>` : ''}
        </div>
      </aside>
      <main class="main"><div class="mtop"><img src="icon.svg" alt=""><b>${esc(NAMA_APP)}</b><span class="grow"></span>${CLOUD ? '<span class="sync ok" id="sync-m"><i></i></span>' : '<span class="pill">Lokal</span>'}</div>
        <div class="content" id="view"></div></main>
      <nav class="bnav">${NAV.map(([id, i, n]) => `<a href="#${id}" data-nav="${id}" class="n-${id}">${ic(i, 21)}<span>${n}</span></a>`).join('')}</nav>
    </div>`;
    if (CLOUD) setSync(Store.status);
  };
  const render = () => {
    if (!$('#view')) shell();
    Kamera.stop(); lepasScanner();
    let r = route();
    if (!VIEWS[r]) r = 'lacak';
    $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === r));
    const v = $('#view');
    v.scrollTop = 0;
    try { VIEWS[r](v); } catch (e) { console.error(e); v.innerHTML = `<div class="alert bad">Terjadi kesalahan: ${esc(e.message)}</div>`; }
  };

  /* ================= halaman SCAN ================= */
  const halamanScan = (el, mode) => {
    const KIRIM = mode === 'kirim';
    const st = { kurir: LS.get('kurir', 'auto'), mp: LS.get('mp', cfg().mpDefault) };
    let kameraOn = false, lastCode = '', lastT = 0;
    const sesi = [];
    el.innerHTML = `<div class="ph ${KIRIM ? 'kirim' : 'retur'}"><div class="ph-ic">${ic(KIRIM ? 'send' : 'undo', 24)}</div>
        <div><h1>${KIRIM ? 'Scan Paket Siap Kirim' : 'Scan Paket Retur'}</h1><p>${KIRIM ? 'Scan semua resi pesanan hari ini → otomatis masuk <b>Siap Di-Pick Up</b>' : 'Scan resi paket yang sudah kembali ke toko → <b>Retur Diterima Toko</b>'}</p></div></div>
      <div class="scan-grid">
        <section class="card scanbox ${KIRIM ? 'kirim' : 'retur'}">
          <div class="opts">
            <label class="f">Ekspedisi<select id="s-kurir">${opt(KURIR, st.kurir, `<option value="auto" ${st.kurir === 'auto' ? 'selected' : ''}>Deteksi otomatis</option>`)}</select></label>
            ${KIRIM ? `<label class="f">Marketplace<select id="s-mp">${opt(MP, st.mp)}</select></label>` : ''}
          </div>
          <div class="scan-in"><span class="si-ic">${ic('barcode', 24)}</span><input id="s-no" placeholder="Scan / ketik nomor resi lalu Enter" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn primary" id="s-go">Simpan</button></div>
          <div class="acts"><button class="btn" id="s-cam">${ic('camera', 17)} Scan pakai kamera</button><button class="btn" id="s-bulk">${ic('copy', 17)} Tempel banyak resi</button></div>
          <div id="s-cambox" class="cambox"></div>
          <div id="s-last" class="last idle"><div class="last-ic">${ic('barcode', 30)}</div><div><b>Siap scan</b><span>Arahkan mesin scanner atau kamera ke barcode resi. Kolom scan otomatis aktif.</span></div></div>
        </section>
        <section>
          <div class="mini-stats">
            <div class="ms ${KIRIM ? 'kirim' : 'retur'}"><span>${KIRIM ? 'Discan sesi ini' : 'Retur sesi ini'}</span><b id="s-n">0</b><small id="s-nd">0 double</small></div>
            <div class="ms"><span>${KIRIM ? 'Total resi hari ini' : 'Retur diterima hari ini'}</span><b id="s-tot">${KIRIM ? hariIniKirim() : hariIniRetur()}</b><small>${fmtTgl(nowIso())}</small></div>
          </div>
          <div class="card flush"><div class="sesi-h"><b>Riwayat scan sesi ini</b><span class="grow"></span><button class="btn sm" id="s-clear">Bersihkan</button></div>
            <div id="s-sesi" class="sesi"></div></div>
        </section>
      </div>`;
    const inp = $('#s-no', el);
    const fokus = () => { if (!$('.modal-bg') && window.innerWidth > 700) inp.focus(); };
    const renderSesi = () => {
      $('#s-n', el).textContent = sesi.filter((x) => x.jenis !== 'dobel' && x.jenis !== 'gagal').length;
      $('#s-nd', el).textContent = sesi.filter((x) => x.jenis === 'dobel').length + ' double';
      $('#s-tot', el).textContent = KIRIM ? hariIniKirim() : hariIniRetur();
      $('#s-sesi', el).innerHTML = sesi.slice(0, 300).map((x) => `<div class="srow sr-${x.jenis}"><span class="dot"></span><div class="grow"><b class="mono">${esc(x.no)}</b><small>${esc(x.judul)}${x.r ? ' · ' + esc(KURIR[x.r.kurir].short) : ''}</small></div><span class="tm">${x.jam}</span></div>`).join('') || '<div class="empty-s">Belum ada scan di sesi ini.</div>';
    };
    const tampil = (h) => {
      const box = $('#s-last', el);
      box.className = 'last ' + h.jenis;
      const i = { ok: 'check', retur: 'undo', dobel: 'alert', warn: 'info', gagal: 'alert' }[h.jenis];
      box.innerHTML = `<div class="last-ic">${ic(i, 30)}</div><div><b>${esc(h.judul)}</b><span>${esc(h.isi)}</span></div>`;
      void box.offsetWidth; box.classList.add('flash');
    };
    const proses = (raw, bulk) => {
      const h = KIRIM ? scanKirim(raw, st) : scanRetur(raw, st);
      sesi.unshift({ ...h, no: norm(raw) || raw, jam: tstr() });
      if (!bulk) { tampil(h); notif(h.jenis, h.judul, h.isi); renderSesi(); }
      return h;
    };
    const prosesBanyak = (arr) => {
      const hs = arr.map((x) => proses(x, true));
      const ok = hs.filter((h) => h.jenis === 'ok' || h.jenis === 'retur').length, db = hs.filter((h) => h.jenis === 'dobel'), wr = hs.filter((h) => h.jenis === 'warn').length;
      renderSesi();
      tampil({ jenis: db.length ? 'dobel' : KIRIM ? 'ok' : 'retur', judul: `${ok} resi tersimpan${db.length ? ` · ${db.length} DOUBLE` : ''}`, isi: `${arr.length} resi diproses${wr ? ` · ${wr} retur tanpa data kirim` : ''}` });
      if (ok) notif(KIRIM ? 'ok' : 'retur', `${ok} resi berhasil discan`, KIRIM ? 'Masuk ke Siap Di-Pick Up' : 'Masuk ke Retur Diterima Toko');
      if (db.length) setTimeout(() => notif('dobel', `${db.length} resi DOUBLE`, db.map((h) => h.r.no).slice(0, 5).join(', ')), 350);
    };
    const kirim = () => { const v = inp.value.trim(); inp.value = ''; if (!v) return fokus(); const arr = pecah(v); if (arr.length > 1) prosesBanyak(arr); else proses(v); fokus(); };
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); kirim(); } };
    $('#s-go', el).onclick = kirim;
    pasangScanner((c) => { inp.value = ''; proses(c); });
    $('#s-kurir', el).onchange = (e) => { st.kurir = e.target.value; LS.set('kurir', st.kurir); fokus(); };
    if ($('#s-mp', el)) $('#s-mp', el).onchange = (e) => { st.mp = e.target.value; LS.set('mp', st.mp); fokus(); };
    $('#s-clear', el).onclick = () => { sesi.length = 0; renderSesi(); fokus(); };
    $('#s-cam', el).onclick = () => {
      kameraOn = !kameraOn;
      $('#s-cam', el).innerHTML = `${ic('camera', 17)} ${kameraOn ? 'Tutup kamera' : 'Scan pakai kamera'}`;
      if (!kameraOn) return Kamera.stop();
      bukaKamera($('#s-cambox', el), (code) => {
        const n = norm(code), t = Date.now();
        if (n === lastCode && t - lastT < 2500) return; /* barcode yang sama masih di depan kamera */
        lastCode = n; lastT = t; proses(code);
      });
    };
    $('#s-bulk', el).onclick = () => modal(KIRIM ? 'Tempel banyak resi (siap kirim)' : 'Tempel banyak resi retur', `
      <p class="muted sm">Salin daftar nomor resi dari marketplace (mis. Shopee Seller Centre / file ekspor pesanan) lalu tempel di sini. Pisahkan dengan baris baru, spasi, atau koma.</p>
      <textarea id="b-ta" rows="10" class="mono" placeholder="JX1234567890&#10;SPXID0123456789&#10;…"></textarea>
      <p class="sm" id="b-n">0 resi terdeteksi</p>`, {
      foot: '<button class="btn" data-x>Batal</button><button class="btn primary" id="b-go">Proses semua</button>',
      onMount: (m, close) => {
        const ta = $('#b-ta', m); ta.focus();
        ta.oninput = () => ($('#b-n', m).textContent = pecah(ta.value).length + ' resi terdeteksi');
        $('[data-x]', m).onclick = () => { close(); fokus(); };
        $('#b-go', m).onclick = () => { const arr = pecah(ta.value); if (!arr.length) return toast('Belum ada nomor resi', 'bad'); close(); prosesBanyak(arr); fokus(); };
      },
    });
    renderSesi();
    fokus();
  };

  /* ================= halaman PELACAKAN ================= */
  const TABS = [['siap', 'Siap Di-Pick Up'], ['jalan', 'Dalam Perjalanan'], ['terkirim', 'Diterima'], ['retur', 'Proses Retur'], ['returOk', 'Retur Diterima'], ['cek', 'Perlu Dicek'], ['semua', 'Semua']];
  const KPI = [['siap', 'box'], ['jalan', 'truck'], ['terkirim', 'check'], ['retur', 'undo'], ['returOk', 'shield'], ['cek', 'alert']];
  const RENTANG = [['hari', 'Hari ini'], ['7', '7 hari'], ['30', '30 hari'], ['semua', 'Semua']];
  const F = { tab: 'siap', rentang: '7', q: '', kurir: '', mp: '' };
  let pilih = new Set();

  const halamanLacak = (el) => {
    const dari = F.rentang === 'hari' ? dstr() : F.rentang === 'semua' ? '0000' : addDays(dstr(), -Number(F.rentang) + 1);
    const basis = Data.list().filter((r) => dstr(new Date(r.waktu)) >= dari || (F.rentang !== 'semua' && alertOf(r)));
    const cnt = (f) => basis.filter(f).length;
    const n = { siap: cnt((r) => r.status === 'siap'), jalan: cnt((r) => r.status === 'jalan'), terkirim: cnt((r) => r.status === 'terkirim'), retur: cnt((r) => r.status === 'retur'), returOk: cnt((r) => r.status === 'returOk'), cek: cnt((r) => !!alertOf(r)), semua: basis.length };
    const ss = norm(F.q);
    const rows = basis.filter((r) => (F.tab === 'semua' ? true : F.tab === 'cek' ? !!alertOf(r) : r.status === F.tab)
      && (!F.kurir || r.kurir === F.kurir) && (!F.mp || r.mp === F.mp) && (!ss || r.no.includes(ss) || norm(r.ket).includes(ss)))
      .sort((a, b) => String(b.waktu).localeCompare(String(a.waktu)));
    pilih = new Set([...pilih].filter((id) => rows.some((r) => r.id === id)));
    const selesai = n.terkirim + n.retur + n.returOk;
    const rasio = selesai ? Math.round((n.terkirim / selesai) * 100) : null;

    el.innerHTML = `<div class="ph"><div class="ph-ic">${ic('truck', 24)}</div><div><h1>Pelacakan Resi</h1><p>J&amp;T Express &amp; Shopee Express · ${fmtTgl(nowIso())}</p></div><span class="grow"></span>
        <div class="ph-acts"><a class="btn kirim" href="#kirim">${ic('send', 16)} Scan Kirim</a><a class="btn retur" href="#retur">${ic('undo', 16)} Scan Retur</a></div></div>
      ${!apiSiap() ? `<div class="alert warn">${ic('info', 18)}<div><b>Pelacakan otomatis belum aktif.</b> Isi API key pelacakan di <a href="#pengaturan">Pengaturan</a> agar status J&amp;T / SPX berubah sendiri. Sementara itu status bisa diubah manual (centang resi → Ubah status) atau dicek lewat tombol cekresi.com di detail resi.</div></div>` : ''}
      <div class="kpi">${KPI.map(([k, i]) => `<button class="k k-${k} ${F.tab === k ? 'on' : ''}" data-tab="${k}"><span class="k-ic">${ic(i, 19)}</span><b>${n[k]}</b><span>${TABS.find((t) => t[0] === k)[1]}</span></button>`).join('')}</div>
      <section class="card">
        <div class="tabs">${TABS.map(([k, nm]) => `<button class="tab ${F.tab === k ? 'on' : ''}" data-tab="${k}">${nm}<i>${n[k]}</i></button>`).join('')}</div>
        <div class="filters">
          <label class="search">${ic('search', 16)}<input id="f-q" placeholder="Cari nomor resi / catatan…" value="${esc(F.q)}"></label>
          <select id="f-k"><option value="">Semua ekspedisi</option>${Object.entries(KURIR).map(([k, v]) => `<option value="${k}" ${F.kurir === k ? 'selected' : ''}>${esc(v.nama)}</option>`).join('')}</select>
          <select id="f-m"><option value="">Semua marketplace</option>${Object.entries(MP).map(([k, v]) => `<option value="${k}" ${F.mp === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
          <div class="seg">${RENTANG.map(([k, nm]) => `<button class="${F.rentang === k ? 'on' : ''}" data-r="${k}">${nm}</button>`).join('')}</div>
        </div>
        <div class="toolbar">
          <label class="ck"><input type="checkbox" id="f-all" ${rows.length && pilih.size === rows.length ? 'checked' : ''}> Pilih semua</label>
          <span class="muted sm">${rows.length} resi${rasio !== null ? ` · tingkat diterima <b>${rasio}%</b>` : ''}</span><span class="grow"></span>
          <span class="sm muted" id="f-prog"></span>
          <button class="btn sm" id="f-track">${ic('refresh', 15)} Lacak ${pilih.size ? pilih.size + ' dipilih' : 'semua'}</button>
          ${pilih.size ? `<button class="btn sm primary" id="f-mass">${ic('edit', 15)} Ubah status (${pilih.size})</button>` : ''}
          <button class="btn sm" id="f-csv">${ic('download', 15)} CSV</button>
        </div>
        <div class="rlist">
          ${rows.length ? `<div class="rhead"><span></span><span>No. Resi</span><span>Ekspedisi</span><span>Status</span><span>Update terakhir</span><span>Discan</span></div>` : ''}
          ${rows.slice(0, 500).map((r) => { const a = alertOf(r); return `<div class="ritem ${a ? 'alerted' : ''} ${pilih.has(r.id) ? 'picked' : ''}" data-open="${r.id}">
            <span class="c-ck"><input type="checkbox" data-pick="${r.id}" ${pilih.has(r.id) ? 'checked' : ''}></span>
            <span class="c-no"><b class="mono">${esc(r.no)}</b>${r.dobel ? ` <em class="dbl" title="Pernah discan ganda">×${r.dobel + 1}</em>` : ''}<small>${esc(MP[r.mp] || '')}${r.ket ? ' · ' + esc(r.ket) : ''}</small></span>
            <span class="c-k">${badgeKurir(r.kurir)}</span>
            <span class="c-st">${badgeStatus(r.status)}${a ? `<small class="warn-t">${ic('alert', 12)} ${esc(a)}</small>` : ''}</span>
            <span class="c-up">${r.cek && r.cek.desc ? `${esc(r.cek.desc.slice(0, 90))}<small>${r.cek.lokasi ? esc(r.cek.lokasi) + ' · ' : ''}${r.cek.lastAt ? fmtJam(r.cek.lastAt) : ''}</small>` : `<small>${esc((r.cek && r.cek.err) || 'Belum dilacak')}</small>`}</span>
            <span class="c-sc">${fmtJam(r.waktu)}<small>${esc(r.oleh || '-')}</small></span></div>`; }).join('') || `<div class="empty">${ic('box', 34)}<b>Belum ada resi di sini</b><span>Mulai dari menu <a href="#kirim">Scan Kirim</a>, atau ubah rentang tanggal.</span></div>`}
        </div>
        ${rows.length > 500 ? `<p class="muted sm">Menampilkan 500 dari ${rows.length} resi. Persempit pencarian.</p>` : ''}
      </section>`;

    const re = () => halamanLacak(el);
    $$('[data-tab]', el).forEach((b) => (b.onclick = () => { F.tab = b.dataset.tab; pilih.clear(); re(); }));
    $$('[data-r]', el).forEach((b) => (b.onclick = () => { F.rentang = b.dataset.r; re(); }));
    let tq; $('#f-q', el).oninput = (e) => { F.q = e.target.value; clearTimeout(tq); tq = setTimeout(() => { re(); const i = $('#f-q', el); i.focus(); i.setSelectionRange(F.q.length, F.q.length); }, 250); };
    $('#f-k', el).onchange = (e) => { F.kurir = e.target.value; re(); };
    $('#f-m', el).onchange = (e) => { F.mp = e.target.value; re(); };
    $$('[data-pick]', el).forEach((b) => { b.onclick = (e) => e.stopPropagation(); b.onchange = () => { b.checked ? pilih.add(b.dataset.pick) : pilih.delete(b.dataset.pick); re(); }; });
    $$('[data-open]', el).forEach((b) => (b.onclick = () => detail(Data.list().find((r) => r.id === b.dataset.open), re)));
    $('#f-all', el).onchange = (e) => { pilih = new Set(e.target.checked ? rows.map((r) => r.id) : []); re(); };
    $('#f-track', el).onclick = async () => {
      const target = (pilih.size ? rows.filter((r) => pilih.has(r.id)) : rows).filter((r) => r.status !== 'returOk');
      if (!target.length) return toast('Tidak ada resi untuk dilacak');
      if (!apiSiap()) { toast('Isi API key pelacakan dulu', 'bad'); return go('pengaturan'); }
      $('#f-track', el).disabled = true;
      await lacakBanyak(target, { onProgress: (i, t) => { const p = $('#f-prog', el); if (p) p.textContent = `Melacak ${i}/${t}…`; } });
      re();
    };
    if ($('#f-mass', el)) $('#f-mass', el).onclick = () => ubahStatus(rows.filter((r) => pilih.has(r.id)), () => { pilih.clear(); re(); });
    $('#f-csv', el).onclick = () => csv(`resi-${F.tab}-${dstr()}.csv`, [
      ['No Resi', 'Ekspedisi', 'Marketplace', 'Status', 'Perlu dicek', 'Update terakhir', 'Lokasi', 'Waktu update', 'Penerima', 'Discan', 'Oleh', 'Dalam perjalanan', 'Diterima', 'Retur', 'Retur diterima toko', 'Catatan'],
      ...rows.map((r) => [r.no, KURIR[r.kurir].nama, MP[r.mp] || '', STATUS[r.status].nama, alertOf(r), (r.cek && r.cek.desc) || '', (r.cek && r.cek.lokasi) || '', r.cek && r.cek.lastAt ? fmtJam(r.cek.lastAt) : '', (r.cek && r.cek.penerima) || '',
        fmtJam(r.waktu), r.oleh || '', r.jalanAt ? fmtJam(r.jalanAt) : '', r.terkirimAt ? fmtJam(r.terkirimAt) : '', r.returAt ? fmtJam(r.returAt) : '', r.returOkAt ? fmtJam(r.returOkAt) : '', r.ket || '']),
    ]);
  };

  const ubahStatus = (arr, done) => modal(`Ubah status ${arr.length} resi`, `
    <p class="muted sm">Contoh: setelah kurir datang mengambil paket, centang semua di tab <b>Siap Di-Pick Up</b> lalu ubah ke <b>Dalam Perjalanan</b>.</p>
    <div class="stpick">${Object.keys(STATUS).map((k) => `<label><input type="radio" name="st" value="${k}" ${k === (arr.length === 1 && arr[0].status === 'siap' ? 'jalan' : 'jalan') ? 'checked' : ''}> ${badgeStatus(k)}</label>`).join('')}</div>`, {
    foot: '<button class="btn" data-x>Batal</button><button class="btn primary" id="st-ok">Simpan</button>',
    onMount: (m, close) => {
      $('[data-x]', m).onclick = close;
      $('#st-ok', m).onclick = () => {
        const s = $('input[name=st]:checked', m).value;
        const ub = arr.filter((r) => { const ok = setStatus(r, s, 'Manual → ' + STATUS[s].nama); if (ok && s === 'returOk') r.returOleh = operator(); return ok; });
        Data.saveMany(ub); close();
        notif('ok', `${ub.length} resi diperbarui`, STATUS[s].nama); done();
      };
    },
  });

  const detail = (r, done) => {
    if (!r) return;
    const a = alertOf(r);
    const hist = (r.cek && r.cek.history) || [];
    const langkah = [['Discan siap kirim', r.tanpaKirim ? null : r.waktu], ['Dalam perjalanan', r.jalanAt], ['Diterima pembeli', r.terkirimAt], ['Proses retur', r.returAt], ['Retur diterima toko', r.returOkAt]].filter((x) => x[1]);
    modal('Resi ' + r.no, `
      <div class="dt-h">${badgeKurir(r.kurir)} ${badgeStatus(r.status)} <span class="muted sm">${esc(MP[r.mp] || '')}</span></div>
      ${a ? `<div class="alert bad">${ic('alert', 18)}<div><b>Perlu dicek:</b> ${esc(a)}</div></div>` : ''}
      <div class="steps">${langkah.map(([t, w]) => `<div><b>${t}</b><span>${fmtJam(w)}</span></div>`).join('')}</div>
      ${r.cek && (r.cek.penerima || r.cek.tujuan) ? `<p class="sm"><b>Penerima:</b> ${esc(r.cek.penerima || '-')}${r.cek.tujuan ? ' · <b>Tujuan:</b> ' + esc(r.cek.tujuan) : ''}</p>` : ''}
      <h4>Riwayat ekspedisi ${r.cek && r.cek.at ? `<span class="muted sm">· dicek ${fmtJam(r.cek.at)}</span>` : ''}</h4>
      <div class="tl">${hist.length ? hist.map((h, i) => `<div class="${i === 0 ? 'on' : ''}"><b>${esc(h.desc)}</b><span>${esc(h.date)}${h.loc ? ' · ' + esc(h.loc) : ''}</span></div>`).join('') : `<p class="muted sm">${esc((r.cek && r.cek.err) || 'Belum ada data pelacakan. Klik "Lacak sekarang".')}</p>`}</div>
      <label class="f" style="margin-top:12px">Catatan (no. pesanan, nama pembeli, isi paket…)<input id="d-ket" value="${esc(r.ket || '')}"></label>
      <div class="row2"><label class="f">Ekspedisi<select id="d-k">${opt(KURIR, r.kurir)}</select></label><label class="f">Marketplace<select id="d-m">${opt(MP, r.mp)}</select></label></div>
      <details class="log"><summary>Log aktivitas (${(r.log || []).length})</summary>${(r.log || []).map((l) => `<div>${fmtJam(l.t)} · ${esc(l.aksi)} · <span class="muted">${esc(l.oleh || '')}</span></div>`).join('')}</details>`, {
      wide: true,
      foot: `<button class="btn danger" id="d-del">${ic('trash', 15)} Hapus</button><span class="grow"></span>
        <a class="btn" target="_blank" rel="noopener" href="https://cekresi.com/?noresi=${encodeURIComponent(r.no)}">${ic('ext', 15)} cekresi.com</a>
        <button class="btn" id="d-st">${ic('edit', 15)} Ubah status</button><button class="btn" id="d-lacak">${ic('refresh', 15)} Lacak sekarang</button><button class="btn primary" id="d-sv">Simpan</button>`,
      onMount: (m, close) => {
        const simpan = () => { r.ket = $('#d-ket', m).value.trim(); r.kurir = $('#d-k', m).value; r.mp = $('#d-m', m).value; Data.save(r); };
        $('#d-sv', m).onclick = () => { simpan(); close(); toast('Tersimpan', 'good'); done(); };
        $('#d-lacak', m).onclick = async () => {
          simpan(); const b = $('#d-lacak', m); b.disabled = true; b.textContent = 'Melacak…';
          try { const s = await lacak(r); Data.save(r); close(); notif(s ? 'ok' : 'warn', s ? 'Status berubah: ' + STATUS[s].nama : 'Pelacakan selesai', (r.cek && (r.cek.desc || r.cek.err)) || ''); done(); detail(r, done); }
          catch (e) { notif('gagal', 'Pelacakan gagal', e.message); b.disabled = false; b.innerHTML = `${ic('refresh', 15)} Lacak sekarang`; }
        };
        $('#d-st', m).onclick = () => { simpan(); close(); ubahStatus([r], done); };
        $('#d-del', m).onclick = async () => { if (!(await ask(`Hapus resi ${r.no}?`, { ok: 'Hapus', danger: true }))) return; Data.remove(r.id); close(); done(); };
      },
    });
  };

  /* ================= halaman PENGATURAN ================= */
  const halamanSet = (el) => {
    const c = cfg();
    el.innerHTML = `<div class="ph"><div class="ph-ic">${ic('settings', 24)}</div><div><h1>Pengaturan</h1><p>${CLOUD ? 'Pengaturan berlaku untuk semua perangkat' : 'Mode lokal — berlaku di perangkat ini'}</p></div></div>
      <div class="set-grid">
      <section class="card">
        <h3>Pelacakan otomatis</h3>
        <p class="muted sm">Memakai API cek resi format <b>Binderbyte</b> (mendukung J&amp;T <code>jnt</code> &amp; Shopee Express <code>spx</code>). Daftar di binderbyte.com untuk mendapat API key.</p>
        <label class="f">Cara terhubung<select id="p-mode">
          <option value="direct" ${c.mode === 'direct' ? 'selected' : ''}>Langsung dari aplikasi (pakai API key)</option>
          <option value="proxy" ${c.mode === 'proxy' ? 'selected' : ''}>Lewat server (API key aman di server)</option></select></label>
        <label class="f" id="p-key-l">API key<input id="p-key" value="${esc(c.key)}" autocomplete="off" placeholder="contoh: 1a2b3c…"></label>
        <label class="f" id="p-url-l">URL server pelacakan ${CLOUD ? '<span class="muted">(kosongkan = Edge Function "resi-track" di Supabase ScanResi)</span>' : ''}<input id="p-url" value="${esc(c.proxyUrl)}" placeholder="https://…"></label>
        <div class="row2"><label class="f">Lacak otomatis tiap (menit)<input id="p-int" type="number" min="15" value="${c.interval}"></label>
        <label class="f">Marketplace bawaan<select id="p-mp">${opt(MP, c.mpDefault)}</select></label></div>
        <h3 style="margin-top:18px">Batas "Perlu Dicek"</h3>
        <div class="row3"><label class="f">Belum di-pick up (hari)<input id="p-pu" type="number" min="1" value="${c.pickupHari}"></label>
        <label class="f">Tanpa pergerakan (hari)<input id="p-mc" type="number" min="1" value="${c.macetHari}"></label>
        <label class="f">Retur belum kembali (hari)<input id="p-rt" type="number" min="1" value="${c.returHari}"></label></div>
        <button class="btn primary" id="p-ok" style="margin-top:14px">Simpan pengaturan</button>
      </section>
      <section>
        <div class="card">
          <h3>Perangkat ini</h3>
          ${CLOUD ? `<p class="sm">Masuk sebagai <b>${esc(Store.user.email)}</b></p>` : `<label class="f">Nama operator (tercatat sebagai penscan)<input id="p-op" value="${esc(LS.get('operator', ''))}" placeholder="mis. Andi (packer)"></label>`}
          <label class="ck" style="margin-top:10px"><input type="checkbox" id="p-snd" ${LS.get('suara', true) ? 'checked' : ''}> Bunyi &amp; getar notifikasi scan</label>
          <div class="acts" style="margin-top:12px"><button class="btn sm" id="p-test-ok">Tes bunyi berhasil</button><button class="btn sm" id="p-test-db">Tes bunyi DOUBLE</button><button class="btn sm" id="p-test-rt">Tes bunyi retur</button></div>
          ${CLOUD ? `<button class="btn" id="p-out" style="margin-top:14px">${ic('logout', 15)} Keluar</button>` : ''}
        </div>
        <div class="card">
          <h3>Data</h3>
          <p class="muted sm">${Data.list().length} resi tersimpan${CLOUD ? ` (${CFG.muatHari || 90} hari terakhir dimuat)` : ' di perangkat ini'}.</p>
          <div class="acts"><button class="btn sm" id="p-exp">${ic('download', 15)} Backup (JSON)</button>${!CLOUD ? `<label class="btn sm">${ic('upload', 15)} Pulihkan backup<input type="file" accept=".json" id="p-imp" hidden></label>` : ''}</div>
          ${!CLOUD ? `<div class="alert info" style="margin-top:12px">${ic('cloud', 18)}<div><b>Ingin dipakai di beberapa HP/laptop sekaligus?</b> Aktifkan <b>mode cloud</b>: buat proyek Supabase khusus ScanResi lalu isi <code>config.js</code> (panduan di README.md).</div></div>` : ''}
        </div>
      </section></div>`;
    const sync = () => { const p = $('#p-mode', el).value === 'proxy'; $('#p-key-l', el).style.display = p ? 'none' : ''; $('#p-url-l', el).style.display = p ? '' : 'none'; };
    $('#p-mode', el).onchange = sync; sync();
    $('#p-ok', el).onclick = async () => {
      try {
        await Data.saveSettings({ ...c, mode: $('#p-mode', el).value, key: $('#p-key', el).value.trim(), proxyUrl: $('#p-url', el).value.trim(), interval: Math.max(15, num($('#p-int', el).value) || 60),
          mpDefault: $('#p-mp', el).value, pickupHari: num($('#p-pu', el).value) || 2, macetHari: num($('#p-mc', el).value) || 4, returHari: num($('#p-rt', el).value) || 7 });
        toast('Pengaturan tersimpan', 'good');
      } catch (e) { toast('Gagal menyimpan: ' + e.message, 'bad'); }
    };
    if ($('#p-op', el)) $('#p-op', el).onchange = (e) => { LS.set('operator', e.target.value.trim()); toast('Nama operator disimpan', 'good'); $('.who b') && ($('.who b').textContent = operator()); };
    $('#p-snd', el).onchange = (e) => LS.set('suara', e.target.checked);
    $('#p-test-ok', el).onclick = () => notif('ok', 'Scan berhasil · Siap Di-Pick Up', 'JX0000000000 · contoh');
    $('#p-test-db', el).onclick = () => notif('dobel', 'PAKET DOUBLE!', 'JX0000000000 sudah discan sebelumnya · contoh');
    $('#p-test-rt', el).onclick = () => notif('retur', 'Retur berhasil diterima', 'SPXID000000000 · contoh');
    $('#p-exp', el).onclick = () => unduh(`backup-scanresi-${dstr()}.json`, JSON.stringify({ app: 'scanresi', v: 1, resi: Data.list(), settings: cfg() }), 'application/json');
    if ($('#p-imp', el)) $('#p-imp', el).onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      const rd = new FileReader();
      rd.onload = async () => {
        try {
          const d = JSON.parse(rd.result); if (d.app !== 'scanresi' || !Array.isArray(d.resi)) throw new Error();
          if (!(await ask(`Ganti data di perangkat ini dengan backup (${d.resi.length} resi)?`, { ok: 'Pulihkan', danger: true }))) return;
          Store.rows = d.resi; local.persist(); if (d.settings) await Data.saveSettings(d.settings); toast('Backup dipulihkan', 'good'); render();
        } catch (er) { toast('File backup tidak valid', 'bad'); }
      };
      rd.readAsText(f);
    };
    if ($('#p-out', el)) $('#p-out', el).onclick = async () => {
      if (pending.size && !(await ask('Masih ada data yang belum terkirim. Tetap keluar?', { ok: 'Keluar', danger: true }))) return;
      await Store.sb.auth.signOut(); location.reload();
    };
  };

  const VIEWS = { lacak: halamanLacak, kirim: (el) => halamanScan(el, 'kirim'), retur: (el) => halamanScan(el, 'retur'), pengaturan: halamanSet };

  /* ================= login (mode cloud) ================= */
  const splash = (msg) => { $('#app').innerHTML = `<div class="login"><div class="login-card center"><img src="icon.svg" alt="" class="lg"><p>${msg}</p></div></div>`; };
  const loginView = (note) => {
    $('#app').innerHTML = `<div class="login"><div class="login-card">
      <img src="icon.svg" alt="" class="lg"><h1>${esc(NAMA_APP)}</h1><p class="muted">Scan &amp; lacak resi marketplace</p>
      ${note ? `<div class="alert bad">${esc(note)}</div>` : ''}
      <label class="f">Email<input id="l-e" type="email" autocomplete="username" value="${esc(LS.get('lastEmail', ''))}"></label>
      <label class="f">Kata sandi<input id="l-p" type="password" autocomplete="current-password"></label>
      <button class="btn primary block" id="l-go">Masuk</button><p class="sm muted center" id="l-msg"></p>
      <p class="sm muted center">Akun dibuat oleh pemilik di Supabase → Authentication → Users.</p></div></div>`;
    const goLogin = async () => {
      const e = $('#l-e').value.trim(), p = $('#l-p').value;
      if (!e || !p) return;
      $('#l-go').disabled = true; $('#l-msg').textContent = 'Masuk…';
      const { data, error } = await Store.sb.auth.signInWithPassword({ email: e, password: p });
      if (error) { $('#l-msg').textContent = /invalid/i.test(error.message) ? 'Email atau kata sandi salah' : error.message; $('#l-go').disabled = false; return; }
      LS.set('lastEmail', e); Store.user = data.user; mulai();
    };
    $('#l-go').onclick = goLogin;
    $('#l-p').onkeydown = (e) => { if (e.key === 'Enter') goLogin(); };
    ($('#l-e').value ? $('#l-p') : $('#l-e')).focus();
  };

  /* ================= boot ================= */
  let booted = false, rT = null;
  Store.listeners.push(() => {
    clearTimeout(rT);
    rT = setTimeout(() => {
      const busy = $('.modal-bg') || ['INPUT', 'TEXTAREA', 'SELECT'].includes((document.activeElement || {}).tagName);
      if (route() === 'lacak' && !busy) render();
    }, 600);
  });
  const mulai = async () => {
    if (CLOUD) {
      splash('Memuat data…');
      try { await cloud.load(); cloud.subscribe(); }
      catch (e) { splash(`Gagal memuat data: ${esc(e.message)}<br><button class="btn" onclick="location.reload()">Coba lagi</button>`); return; }
    } else local.load();
    booted = true;
    $('#app').innerHTML = '';
    if (!location.hash) go('kirim');
    render();
    setInterval(autoLacak, 5 * 60000);
    setTimeout(autoLacak, 15000);
  };
  window.addEventListener('hashchange', () => booted && render());
  if (CLOUD) {
    splash('Menghubungkan…');
    cloud.loadLib().then(() => (Store.user ? mulai() : loginView())).catch((e) => splash(`Tidak bisa terhubung: ${esc(e.message)}<br><button class="btn" onclick="location.reload()">Coba lagi</button>`));
  } else mulai();

  window.ScanResi = { norm, pecah, tebakKurir, olahJawaban, alertOf };
})();
