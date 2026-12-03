/* Impor data dari backup aplikasi KonterBro (sudah dikonversi ke JSON per outlet).
   Mengganti data outlet MU Komunika (Cipondoh / Cipacing): akun aset, katalog barang, stok,
   saldo awal, riwayat transaksi, mutasi saldo, pengeluaran, tiket servis, pelanggan, supplier & pembelian.
   Data Kasyaf Komunika 23 dan akun karyawan tidak disentuh. */
'use strict';
(() => {
  const RANGED = ['transaksi', 'pengeluaran', 'mutasiSaldo', 'shifts', 'mutasiStok', 'pembelian', 'serviceTiket', 'beban'];

  App.imporKonterBro = (bundles) => {
    const u = App.user();
    if (!u || u.role !== 'owner') throw new Error('Hanya owner');
    const outs = bundles.map((b) => b.outlet);
    const now = new Date().toISOString();
    RANGED.forEach((c) => { if (!Array.isArray(DB[c])) DB[c] = []; });
    ['supplier', 'pelanggan'].forEach((c) => { if (!Array.isArray(DB[c])) DB[c] = []; });

    /* 1. akun aset MU: ganti semua akun non-tunai milik pembukuan MU dengan akun dari backup */
    const kanal = new Map();
    bundles.forEach((b) => b.kanal.forEach((k) => { if (!kanal.has(k.id)) kanal.set(k.id, k); }));
    DB.kanal = [...DB.kanal.filter((k) => k.tipe === 'cash' || (k.usaha || 'mu') !== 'mu'), ...kanal.values()];
    if (!DB.kanal.some((k) => k.id === 'cash')) DB.kanal.unshift({ id: 'cash', nama: 'Cash', tipe: 'cash' });

    /* 2. katalog barang: diganti barang dari backup (gabungan kedua outlet, harga dari outlet pertama) */
    const barang = new Map();
    bundles.forEach((b) => b.barang.forEach((x) => { if (!barang.has(x.id)) barang.set(x.id, { ...x, stok: {} }); }));
    DB.barang = [...barang.values()];

    /* 3. data per outlet: hapus yang lama, isi dari backup */
    RANGED.forEach((c) => (DB[c] = DB[c].filter((x) => !outs.includes(x.outletId))));
    DB.mutasiStok = DB.mutasiStok.filter((m) => DB.barang.some((b) => b.id === m.barangId) || !outs.includes(m.outletId));
    bundles.forEach((b) => {
      b.stokAwal.forEach((m) => DB.mutasiStok.push({ ...m, waktu: now, userId: u.id }));
      b.transaksi.forEach((t) => DB.transaksi.push({ ...t, kasirId: u.id }));
      b.mutasiSaldo.forEach((m) => DB.mutasiSaldo.push({ ...m, userId: u.id }));
      b.pengeluaran.forEach((p) => DB.pengeluaran.push({ ...p, kasirId: u.id }));
      b.serviceTiket.forEach((t) => DB.serviceTiket.push({ ...t, oleh: u.id, teknisi: u.id }));
      b.pembelian.forEach((p) => DB.pembelian.push({ ...p, userId: u.id }));
      b.supplier.forEach((s) => { if (!DB.supplier.some((x) => x.id === s.id)) DB.supplier.push(s); });
      b.pelanggan.forEach((p) => { if (!DB.pelanggan.some((x) => x.id === p.id)) DB.pelanggan.push(p); });
      /* saldo awal: tutup kas pada saat impor = saldo akhir di KonterBro (riwayat sebelum ini tidak dihitung ulang) */
      DB.shifts.push({ id: 'kb_saldo_' + b.outlet, outletId: b.outlet, kasirId: u.id, buka: now, tutup: now, status: 'closed', saldoAwal: { ...b.saldo }, saldoFisik: { ...b.saldo }, saldoSistem: { ...b.saldo }, selisih: 0, approval: 'ok', ket: 'Saldo awal dari backup KonterBro', impor: 'konterbro' });
      const o = DB.outlets.find((x) => x.id === b.outlet);
      if (o && b.toko) { if (b.toko.alamat) o.alamat = b.toko.alamat; if (b.toko.hp) o.hp = b.toko.hp; }
    });
    /* stok tampil langsung (di cloud, stok dihitung ulang dari mutasi stok saat dimuat) */
    DB.mutasiStok.forEach((m) => { const b = DB.barang.find((x) => x.id === m.barangId); if (b) b.stok[m.outletId] = (b.stok[m.outletId] || 0) + (m.qty || 0); });
    App.log('impor KonterBro', bundles.map((b) => `${App.outletName(b.outlet)}: ${b.transaksi.length} transaksi, ${b.barang.length} barang`).join(' · '));
    App.save();
    return bundles.map((b) => ({ outlet: b.outlet, ...b.ringkas }));
  };
})();
