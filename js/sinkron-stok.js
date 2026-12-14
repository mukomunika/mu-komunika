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

  /* opt: { nolkanSisanya: barang katalog yang tidak ada di file distok 0, buatBaru: barang tak dikenal dibuat, minMirip } */
  App.sinkronStok = (outlet, items, opt = {}) => {
    const u = App.user();
    const now = new Date().toISOString();
    const minMirip = opt.minMirip || 0.86;
    const idx = DB.barang.map((b) => ({ b, n: norm(b.nama), bc: String(b.barcode || '').trim() }));
    const byNama = new Map(idx.map((x) => [x.n, x.b]));
    const byBc = new Map(idx.filter((x) => x.bc).map((x) => [x.bc, x.b]));
    const target = new Map(); /* barangId -> { qty, beli, jual } */
    const rep = { outlet, cocokBarcode: 0, cocokNama: 0, cocokMirip: [], dibuat: [], tidakDikenal: [], stokTakTerbaca: [], dinolkan: 0 };
    items.forEach((it) => {
      if (it.stok === null || it.stok === undefined) { rep.stokTakTerbaca.push(it.nama); return; }
      const n = norm(it.nama);
      let b = (it.barcode && byBc.get(String(it.barcode).trim())) || null;
      if (b) rep.cocokBarcode++;
      else if ((b = byNama.get(n))) rep.cocokNama++;
      else {
        let best = null, skor = 0;
        idx.forEach((x) => { if (Math.abs(x.n.length - n.length) > 6) return; const s = mirip(n, x.n); if (s > skor) { skor = s; best = x.b; } });
        if (best && skor >= minMirip) { b = best; rep.cocokMirip.push(`${it.nama} → ${best.nama}`); }
      }
      if (!b && opt.buatBaru) {
        b = { id: 'kb_' + n.toLowerCase(), kat: KAT[String(it.kat || '').toUpperCase()] || opt.katDefault || 'acc', nama: it.nama, hargaBeli: Math.round(it.beli || 0), hargaJual: Math.round(it.jual || it.beli || 0), stok: {}, min: 2 };
        if (it.barcode) b.barcode = String(it.barcode).trim();
        if (b.kat === 'service') b.sparepart = true;
        if (!DB.barang.some((x) => x.id === b.id)) { DB.barang.push(b); idx.push({ b, n, bc: b.barcode || '' }); byNama.set(n, b); }
        rep.dibuat.push(it.nama);
      }
      if (!b) { rep.tidakDikenal.push(it.nama); return; }
      const t = target.get(b.id) || { qty: 0, beli: null, jual: null };
      t.qty += Math.round(it.stok);
      /* tolak harga hasil salah baca (mis. 16.546,15 terbaca 1.654.615): modal > 1,5× jual atau jual > 8× modal */
      const beli = Math.round(it.beli || 0), jual = Math.round(it.jual || 0);
      if (beli && jual && (beli > jual * 1.5 || jual > beli * 8)) { (rep.hargaDitolak = rep.hargaDitolak || []).push(`${it.nama}: modal ${beli}, jual ${jual}`); }
      else { if (beli) t.beli = beli; if (jual) t.jual = jual; }
      target.set(b.id, t);
    });
    if (opt.uji) { rep.barangDiset = target.size; rep.totalFile = [...target.values()].reduce((a, t) => a + Math.max(0, t.qty), 0); if (opt.buatBaru) DB.barang = DB.barang.filter((b) => !rep.dibuat.includes(b.nama) || b.stok[outlet] !== undefined); return rep; }
    const tambah = (b, qty, extra) => { DB.mutasiStok.push({ id: uid(), barangId: b.id, outletId: outlet, qty, waktu: now, userId: u.id, ref: 'SINKRON-STOK', ...extra }); b.stok[outlet] = (b.stok[outlet] || 0) + qty; };
    DB.barang.forEach((b) => {
      b.stok = b.stok || {};
      const cur = b.stok[outlet] || 0, t = target.get(b.id); const ha = App.hargaAktif(b, outlet); /* harga outlet saat ini, dipakai bila file tidak memberi harga */
      if (t) App.masukOutlet(b, outlet);
      if (!t) { if (opt.nolkanSisanya && cur) { tambah(b, -cur, { sumber: 'penyesuaian stok (tidak ada di file)' }); rep.dinolkan++; } return; }
      if (cur) tambah(b, -cur, { sumber: 'penyesuaian stok (sinkron file)' });
      if (t.qty > 0) tambah(b, t.qty, { sumber: 'stok opname (sinkron file)', modal: t.beli ?? ha.modal ?? b.hargaBeli, jual: t.jual ?? ha.jual ?? b.hargaJual });
      if (t.jual) App.setJual(b, outlet, t.jual);
    });
    rep.barangDiset = target.size;
    rep.totalStok = sum(DB.barang, (b) => Math.max(0, b.stok[outlet] || 0));
    App.log('sinkron stok', `${App.outletName(outlet)}: ${target.size} barang, total ${rep.totalStok} pcs`);
    App.save();
    return rep;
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
