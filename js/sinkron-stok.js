/* Sinkron stok per outlet dari file daftar stok (Excel → JSON).
   Stok outlet disetel sama dengan file: stok lama dinolkan (penyesuaian), lalu diisi jumlah di file
   dengan harga beli/jual dari file. Barang dicocokkan lewat barcode, nama persis, atau nama mirip (salah ketik). */
'use strict';
(() => {
  const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const KAT = { AKSESORIS: 'acc', ROKOK: 'rokok', ROKOK_KETENG: 'keteng', KETENG: 'keteng', PERDANA: 'perdana', VOUCHER: 'voucher', VOUCHER_KARTU: 'voucher', SPAREPART: 'service', FISIK: 'acc' };
  const lev = (a, b) => {
    if (a === b) return 0;
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
    return prev[n];
  };
  const mirip = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);
  /* kategori di file yang bukan bawaan (mis. MINUMAN_DAN_KOPI) → kategori buatan sendiri dengan kata depan sama (mis. Minuman) */
  const katCustom = (k) => { const w = norm(String(k || '').split(/[_\s]/)[0]); return w ? (App.katBarang().find((x) => norm(x.nama).startsWith(w)) || {}).id : undefined; };

  /* Cocokkan isi file dengan katalog. Tidak mengubah apa pun.
     Barang yang sudah tampil di toko itu didahulukan bila ada nama kembar di toko lain.
     opt.angkaSama: nama mirip harus berangka sama (12 / 16 / 20 batang = barang berbeda). */
  App.rencanaSinkron = (outlet, items, opt = {}) => {
    const minMirip = opt.minMirip || 0.86;
    const angka = (s) => s.replace(/\D/g, '');
    const diSini = (b) => App.diOutlet(b, outlet);
    const idx = DB.barang.map((b) => ({ b, n: norm(b.nama), bc: String(b.barcode || '').trim() })).sort((x, y) => diSini(x.b) - diSini(y.b)); /* toko ini terakhir → menang di Map */
    const byNama = new Map(idx.map((x) => [x.n, x.b]));
    const byBc = new Map(idx.filter((x) => x.bc).map((x) => [x.bc, x.b]));
    const rows = [];
    items.forEach((it) => {
      const n = norm(it.nama);
      if (it.stok === null || it.stok === undefined || isNaN(it.stok)) { rows.push({ it, b: null, cara: 'stok?' }); return; }
      let b = (it.barcode && byBc.get(String(it.barcode).trim())) || null, cara = b ? 'barcode' : '';
      if (!b && (b = byNama.get(n))) cara = 'nama';
      if (!b) {
        let best = null, skor = 0;
        idx.forEach((x) => { if (Math.abs(x.n.length - n.length) > 6) return; if (opt.angkaSama && angka(x.n) !== angka(n)) return; const s = mirip(n, x.n) + (diSini(x.b) ? 0.001 : 0); if (s > skor) { skor = s; best = x.b; } });
        if (best && skor >= minMirip) { b = best; cara = 'mirip'; }
      }
      rows.push({ it, b, cara: b ? cara : 'baru' });
    });
    return rows;
  };

  /* opt: { nolkanSisanya: barang toko ini yang tidak ada di file distok 0, buatBaru: barang tak dikenal dibuat (khusus toko ini),
          angkaSama, minMirip, uji: hanya laporan }. Hanya stok toko `outlet` yang diubah; stok toko lain tidak disentuh. */
  App.sinkronStok = (outlet, items, opt = {}) => {
    const u = App.user();
    const now = new Date().toISOString();
    const rows = App.rencanaSinkron(outlet, items, opt);
    const target = new Map(); /* barangId -> { qty, beli, jual } */
    const rep = { outlet, cocokBarcode: 0, cocokNama: 0, cocokMirip: [], dibuat: [], tidakDikenal: [], stokTakTerbaca: [], dinolkan: 0 };
    rows.forEach(({ it, b, cara }) => {
      if (cara === 'stok?') { rep.stokTakTerbaca.push(it.nama); return; }
      if (cara === 'barcode') rep.cocokBarcode++;
      else if (cara === 'nama') rep.cocokNama++;
      else if (cara === 'mirip') rep.cocokMirip.push(`${it.nama} → ${b.nama}`);
      if (!b && opt.buatBaru) {
        const n = norm(it.nama);
        b = DB.barang.find((x) => x.id === 'kb_' + n.toLowerCase());
        if (!b) {
          b = { id: 'kb_' + n.toLowerCase(), kat: KAT[String(it.kat || '').toUpperCase()] || katCustom(it.kat) || opt.katDefault || 'acc', nama: it.nama, hargaBeli: Math.round(it.beli || 0), hargaJual: Math.round(it.jual || it.beli || 0), stok: {}, min: 2, outlets: [outlet] };
          if (it.barcode) b.barcode = String(it.barcode).trim();
          if (b.kat === 'service') b.sparepart = true;
          if (!opt.uji) DB.barang.push(b);
        }
        rep.dibuat.push(it.nama);
      }
      if (!b) { rep.tidakDikenal.push(it.nama); return; }
      const t = target.get(b.id) || { qty: 0, beli: null, jual: null, b };
      t.qty += Math.round(it.stok);
      /* tolak harga hasil salah baca (mis. 16.546,15 terbaca 1.654.615): modal > 1,5× jual atau jual > 8× modal */
      const beli = Math.round(it.beli || 0), jual = Math.round(it.jual || 0);
      if (beli && jual && (beli > jual * 1.5 || jual > beli * 8)) { (rep.hargaDitolak = rep.hargaDitolak || []).push(`${it.nama}: modal ${beli}, jual ${jual}`); }
      else { if (beli) t.beli = beli; if (jual) t.jual = jual; }
      target.set(b.id, t);
    });
    /* rincian perubahan stok toko ini (untuk pratinjau) */
    rep.ubah = [];
    DB.barang.forEach((b) => { const cur = (b.stok || {})[outlet] || 0, t = target.get(b.id); if (t) { if (cur !== t.qty) rep.ubah.push({ nama: b.nama, lama: cur, baru: t.qty }); } else if (opt.nolkanSisanya && cur) rep.ubah.push({ nama: b.nama, lama: cur, baru: 0, luar: true }); });
    target.forEach((t, id) => { if (!DB.barang.some((b) => b.id === id) && t.qty) rep.ubah.push({ nama: t.b.nama, lama: 0, baru: t.qty, baruDibuat: true }); });
    rep.barangDiset = target.size;
    rep.totalFile = [...target.values()].reduce((a, t) => a + Math.max(0, t.qty), 0);
    if (opt.uji) return rep;
    const tambah = (b, qty, extra) => { DB.mutasiStok.push({ id: uid(), barangId: b.id, outletId: outlet, qty, waktu: now, userId: u.id, ref: 'SINKRON-STOK', ...extra }); b.stok[outlet] = (b.stok[outlet] || 0) + qty; };
    DB.barang.forEach((b) => {
      b.stok = b.stok || {};
      const cur = b.stok[outlet] || 0, t = target.get(b.id); const ha = App.hargaAktif(b, outlet); /* harga outlet saat ini, dipakai bila file tidak memberi harga */
      if (t) App.masukOutlet(b, outlet);
      if (!t) { if (opt.nolkanSisanya && cur) { tambah(b, -cur, { sumber: 'penyesuaian stok (tidak ada di file)' }); rep.dinolkan++; } return; }
      if (cur === t.qty && !t.beli && !t.jual) return; /* sudah sama: tidak perlu mutasi */
      if (cur) tambah(b, -cur, { sumber: 'penyesuaian stok (sinkron file)' });
      if (t.qty > 0) tambah(b, t.qty, { sumber: 'stok opname (sinkron file)', modal: t.beli ?? ha.modal ?? b.hargaBeli, jual: t.jual ?? ha.jual ?? b.hargaJual });
      if (t.jual) App.setJual(b, outlet, t.jual);
    });
    rep.totalStok = sum(DB.barang, (b) => Math.max(0, b.stok[outlet] || 0));
    App.log('sinkron stok', `${App.outletName(outlet)}: ${target.size} barang, ${rep.ubah.length} berubah, total ${rep.totalStok} pcs`);
    App.save();
    return rep;
  };

  /* ---------- baca file daftar stok ----------
     PDF "Lembar Cek Stok (Stock Opname)" (kolom NO · BARCODE · NAMA PRODUK · KATEGORI · STOK APP) atau CSV/TSV
     dengan kolom nama & stok (barcode, kategori boleh). Hasil: [{ no, barcode, nama, kat, stok }] */
  App.parseOpname = (pages) => {
    const out = [];
    let H = null;
    pages.forEach((its) => {
      const T = its.map((i) => ({ s: String(i.s).trim(), x: i.x, y: i.y, c: i.x + (i.w || 0) / 2 })).filter((i) => i.s); /* c = titik tengah teks (kategori ditulis rata tengah) */
      const find = (re) => T.find((i) => re.test(i.s));
      const hNama = find(/^NAMA PRODUK$/i), hKat = find(/^KATEGORI$/i), hStok = find(/^STOK( APP)?$/i), hAkt = find(/^AKTUAL$/i), hBc = find(/^BARCODE$/i);
      if (hNama && hKat && hStok) H = { bc: hBc ? hBc.x - 12 : hNama.x - 40, nama: hNama.x - 4, kat: hKat.x - 12, stok: hStok.x - 14, akt: hAkt ? hAkt.x - 4 : hStok.x + 30, top: Math.min(hNama.y, hStok.y) - 4 };
      if (!H) return;
      const body = T.filter((i) => !hNama || i.y < H.top);
      const nums = body.filter((i) => i.x < H.bc && /^\d+$/.test(i.s));
      const rows = nums.map((n) => ({ no: +n.s, y: n.y, nama: [], kat: [], stok: [], bc: [] }));
      if (!rows.length) return;
      const near = (y, max) => { let r = null, d = max; rows.forEach((w) => { const e = Math.abs(w.y - y); if (e <= d) { d = e; r = w; } }); return r; };
      body.forEach((i) => {
        if (i.x < H.bc) return;
        const col = i.c < H.nama ? 'bc' : i.c < H.kat ? 'nama' : i.c < H.stok ? 'kat' : i.c < H.akt ? 'stok' : null;
        if (!col) return;
        const r = near(i.y, col === 'nama' ? 40 : 8);
        if (r) r[col].push(i);
      });
      rows.forEach((r) => {
        const txt = (a) => a.sort((p, q) => q.y - p.y || p.x - q.x).map((i) => i.s).join(' ').replace(/\s+/g, ' ').trim();
        const st = txt(r.stok).replace(/[^\d-]/g, '');
        const bc = txt(r.bc);
        out.push({ no: r.no, barcode: bc === '-' ? '' : bc, nama: txt(r.nama), kat: txt(r.kat), stok: st === '' ? null : +st });
      });
    });
    return out.filter((r) => r.nama);
  };
  App.parseStokCSV = (text) => {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
    if (!lines.length) return [];
    const sep = [';', '\t', ','].sort((a, b) => lines[0].split(b).length - lines[0].split(a).length)[0];
    const cells = (l) => { const r = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { r.push(cur); cur = ''; } else cur += ch; } r.push(cur); return r.map((c) => c.trim()); };
    const head = cells(lines[0]).map((h) => h.toLowerCase());
    const col = (re) => head.findIndex((h) => re.test(h));
    const iN = col(/nama|produk|barang/), iS = col(/stok|qty|jumlah/), iB = col(/barcode|kode/), iK = col(/kategori/);
    if (iN < 0 || iS < 0) throw new Error('File CSV harus punya kolom "nama" dan "stok" di baris pertama.');
    return lines.slice(1).map((l) => { const c = cells(l); const s = String(c[iS] || '').replace(/[^\d-]/g, ''); return { nama: c[iN] || '', stok: s === '' ? null : +s, barcode: iB >= 0 ? c[iB] || '' : '', kat: iK >= 0 ? c[iK] || '' : '' }; }).filter((r) => r.nama);
  };
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/';
  const muatPdfjs = () => window.pdfjsLib ? Promise.resolve(window.pdfjsLib) : new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = PDFJS + 'pdf.min.js';
    s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; res(window.pdfjsLib); };
    s.onerror = () => rej(new Error('Gagal memuat pembaca PDF. Periksa koneksi internet.')); document.head.appendChild(s);
  });
  App.bacaFileStok = async (file) => {
    if (/\.pdf$/i.test(file.name) || file.type === 'application/pdf') {
      const lib = await muatPdfjs();
      const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      const pages = [];
      for (let p = 1; p <= doc.numPages; p++) { const tc = await (await doc.getPage(p)).getTextContent(); pages.push(tc.items.map((i) => ({ s: i.str, x: i.transform[4], y: i.transform[5], w: i.width }))); }
      return App.parseOpname(pages);
    }
    return App.parseStokCSV(await file.text());
  };

  /* Katalog per toko: barang di file daftar barang/stok toko itu (dicocokkan seperti di atas) + barang yang masih
     punya stok di toko itu → tampil di toko itu. Barang lain disembunyikan dari Kasir & Inventory toko itu.
     items: [{ nama, barcode? }]. opt.uji: hanya laporan, tidak menyimpan. opt.angkaSama: nama mirip harus berangka sama
     (12 / 16 / 20 batang dianggap barang berbeda; jangan dipakai untuk hasil OCR PDF). */
  App.katalogOutlet = (outlet, items, opt = {}) => {
    const minMirip = opt.minMirip || 0.86;
    const idx = DB.barang.map((b) => ({ b, n: norm(b.nama), bc: String(b.barcode || '').trim() }));
    const byNama = new Map(idx.map((x) => [x.n, x.b]));
    const byBc = new Map(idx.filter((x) => x.bc).map((x) => [x.bc, x.b]));
    const ada = new Set();
    const rep = { outlet, diFile: items.length, cocok: 0, cocokMirip: [], tidakDikenal: [] };
    items.forEach((it) => {
      const n = norm(it.nama);
      let b = (it.barcode && byBc.get(String(it.barcode).trim())) || byNama.get(n) || null;
      if (!b) {
        let best = null, skor = 0;
        const angka = (s) => s.replace(/\D/g, '');
        idx.forEach((x) => { if (Math.abs(x.n.length - n.length) > 6) return; if (opt.angkaSama && angka(x.n) !== angka(n)) return; const s = mirip(n, x.n); if (s > skor) { skor = s; best = x.b; } });
        if (best && skor >= minMirip) { b = best; rep.cocokMirip.push(`${it.nama} → ${best.nama}`); }
      }
      if (!b) { rep.tidakDikenal.push(it.nama); return; }
      rep.cocok++; ada.add(b.id);
    });
    /* keteng ikut induknya (dan sebaliknya) */
    DB.barang.forEach((b) => { if (b.induk && (ada.has(b.induk) || ada.has(b.id))) { ada.add(b.induk); ada.add(b.id); } });
    let masuk = 0, keluar = 0;
    const semua = DB.outlets.map((o) => o.id);
    DB.barang.forEach((b) => {
      const ya = ada.has(b.id) || ((b.stok || {})[outlet] || 0) !== 0;
      if (ya) masuk++; else keluar++;
      if (opt.uji) return;
      const cur = Array.isArray(b.outlets) ? b.outlets : semua.slice();
      b.outlets = ya ? (cur.includes(outlet) ? cur : [...cur, outlet]) : cur.filter((x) => x !== outlet);
    });
    Object.assign(rep, { tampil: masuk, disembunyikan: keluar });
    if (!opt.uji) { App.log('katalog toko', `${App.outletName(outlet)}: ${masuk} barang tampil, ${keluar} disembunyikan`); App.save(); }
    return rep;
  };
})();
