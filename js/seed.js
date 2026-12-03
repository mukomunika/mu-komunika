/* Data awal + data demo. Harga produk contoh — sesuaikan di menu Inventory / Pengaturan. */
'use strict';
App.seed = (withDemo = true) => {
  const db = {
    version: 1,
    outlets: [
      { id: 'cpd', nama: 'MU Komunika Cipondoh', alamat: 'Cipondoh RT06/RW06, Bandung', hp: '081212151533', lat: null, lng: null, radius: 100, jamMasuk: '08:00', toleransi: 10 },
      { id: 'cpc', nama: 'MU Komunika Cipacing', alamat: 'Cipacing, Sumedang', hp: '', lat: null, lng: null, radius: 100, jamMasuk: '08:00', toleransi: 10 },
      { id: 'ksf', nama: 'Kasyaf Komunika 23', alamat: 'Cimekar, Bandung', hp: '', usaha: 'kasyaf', logo: 'assets/logo-kasyaf.jpg', lat: null, lng: null, radius: 100, jamMasuk: '08:00', toleransi: 10 },
    ],
    users: [
      { id: 'u_owner', nama: 'Owner', role: 'owner', jabatan: 'Owner', outletId: 'cpd', pin: '123456', gajiHarian: 0, makanHarian: 0, theme: 'sage', aktif: true, hp: '' },
      { id: 'u_cpd1', nama: 'Frontliner Cipondoh 1', role: 'kasir', jabatan: 'Frontliner', outletId: 'cpd', pin: '111111', gajiHarian: 50000, makanHarian: 15000, theme: 'sage', aktif: true, hp: '' },
      { id: 'u_cpd2', nama: 'Frontliner Cipondoh 2', role: 'kasir', jabatan: 'Frontliner', outletId: 'cpd', pin: '222222', gajiHarian: 50000, makanHarian: 15000, theme: 'biru', aktif: true, hp: '' },
      { id: 'u_cpd3', nama: 'Teknisi Service Cipondoh', role: 'kasir', jabatan: 'Service', outletId: 'cpd', pin: '333333', gajiHarian: 50000, makanHarian: 15000, theme: 'mu', aktif: true, hp: '' },
      { id: 'u_cpc1', nama: 'Kiki', role: 'kasir', jabatan: 'Frontliner', outletId: 'cpc', pin: '444444', gajiHarian: 50000, makanHarian: 15000, theme: 'orange', aktif: true, hp: '' },
      { id: 'u_cpc2', nama: 'Frontliner Cipacing 2', role: 'kasir', jabatan: 'Frontliner', outletId: 'cpc', pin: '555555', gajiHarian: 50000, makanHarian: 15000, theme: 'sage', aktif: true, hp: '' },
    ],
    kanal: [
      { id: 'cash', nama: 'Cash', tipe: 'cash' },
      { id: 'bri', nama: 'BRI', tipe: 'bank' },
      { id: 'bca', nama: 'BCA', tipe: 'bank' },
      { id: 'mandiri', nama: 'Mandiri', tipe: 'bank' },
      { id: 'allo', nama: 'Allo Bank', tipe: 'bank' },
      { id: 'seabank', nama: 'SeaBank', tipe: 'bank' },
      { id: 'edc', nama: 'EDC BCA', tipe: 'edc' },
      { id: 'qris', nama: 'QRIS', tipe: 'qris' },
      { id: 'dana', nama: 'DANA', tipe: 'ewallet' },
      { id: 'gopay', nama: 'GoPay', tipe: 'ewallet' },
      { id: 'ovo', nama: 'OVO', tipe: 'ewallet' },
      { id: 'shopee', nama: 'ShopeePay', tipe: 'ewallet' },
      ...[
        ['sagara', 'Sagara'], ['sinergi', 'Sinergi + Order'], ['orderkuota', 'Order Kuota'], ['digipos', 'Digipos'],
        ['sidompul', 'Sidompul'], ['rita', 'Rita'], ['isample', 'I Sample'], ['propana', 'Propana'],
      ].map(([id, nama]) => ({
        id: 'srv_' + id, nama, tipe: 'server', mode: 'manual',
        api: { url: '', member: '', pin: '', password: '', template: '{url}?memberID={member}&pin={pin}&password={password}&product={kode}&dest={tujuan}&refID={ref}', snRegex: 'SN[:= ]+([A-Za-z0-9\\-/]+)', proxy: '' },
      })),
    ],
    tarif: {
      rows: [
        { min: 10000, max: 100000, fee: 2000 }, { min: 101000, max: 200000, fee: 3000 }, { min: 201000, max: 400000, fee: 4000 },
        { min: 401000, max: 1000000, fee: 5000 }, { min: 1001000, max: 2000000, fee: 7000 }, { min: 2001000, max: 3000000, fee: 10000 },
        { min: 3001000, max: 4000000, fee: 15000 }, { min: 4001000, max: 5000000, fee: 20000 }, { min: 5001000, max: 6000000, fee: 25000 },
        { min: 6001000, max: 7000000, fee: 30000 }, { min: 7001000, max: 8000000, fee: 35000 }, { min: 8001000, max: 10000000, fee: 40000 },
      ],
      stepNominal: 1000000, stepFee: 5000,
    },
    produkSP: [],
    barang: [],
    transaksi: [], pengeluaran: [], mutasiSaldo: [], shifts: [], mutasiStok: [],
    absensi: [], kasbon: [], bonus: [], gajiBayar: [],
    pelanggan: [], aiChats: {}, log: [], counter: {},
    beban: [], supplier: [], pembelian: [],
    settings: { slogan: 'Buy More, Save More', footerStruk: 'Terima kasih telah bertransaksi di MU Komunika', kertas: '58', apiKey: '', aiModel: 'claude-opus-5-5', demo: withDemo },
  };

  /* produk SP contoh (harga modal/jual perkiraan, ubah di Inventory > Produk SP) */
  const sp = (jenis, op, nom, modal, jual, srv = 'srv_sagara') => ({ id: uid(), jenis, operator: op, nama: `${op} ${typeof nom === 'number' ? fmtNum(nom) : nom}`, kode: (op.slice(0, 3) + (typeof nom === 'number' ? nom / 1000 : nom)).toUpperCase().replace(/\s/g, ''), modal, jual, serverId: srv, aktif: true });
  [['Telkomsel', [[5000, 5650, 7000], [10000, 10600, 12000], [20000, 20300, 22000], [25000, 25200, 27000], [50000, 49700, 52000], [100000, 98000, 101000]]],
   ['Indosat', [[5000, 5900, 7000], [10000, 10900, 12000], [20000, 20200, 22000], [50000, 49200, 52000]]],
   ['XL', [[5000, 5850, 7000], [10000, 10800, 12000], [25000, 24900, 27000], [50000, 49300, 52000]]],
   ['Tri', [[5000, 5500, 7000], [10000, 10300, 12000], [20000, 19900, 22000]]],
   ['Smartfren', [[10000, 10200, 12000], [20000, 19800, 22000]]]].forEach(([op, list]) => list.forEach(([n, m, j]) => db.produkSP.push(sp('Pulsa', op, n, m, j))));
  [['Telkomsel', 'Data 5GB 30H', 45500, 50000], ['Telkomsel', 'Data 12GB 30H', 78000, 85000], ['Indosat', 'Freedom 10GB', 41000, 45000], ['XL', 'Xtra Combo 10GB', 52000, 57000], ['Tri', 'AON 6GB', 30500, 35000], ['Axis', 'Bronet 4GB', 24000, 28000]]
    .forEach(([op, n, m, j]) => db.produkSP.push({ ...sp('Paket', op, n, m, j, 'srv_sinergi'), nama: `${op} ${n}` }));
  [[20000, 20300, 22500], [50000, 50300, 52500], [100000, 100300, 102500], [200000, 200300, 202500], [500000, 500300, 502500]]
    .forEach(([n, m, j]) => db.produkSP.push({ ...sp('Token', 'PLN', n, m, j, 'srv_orderkuota'), nama: `Token PLN ${fmtNum(n)}` }));
  [['PLN Pascabayar', 0, 3000], ['BPJS Kesehatan', 0, 3000], ['PDAM', 0, 3000]].forEach(([n, m, j]) => db.produkSP.push({ id: uid(), jenis: 'Tagihan', operator: n, nama: n, kode: n.slice(0, 4).toUpperCase(), modal: m, jual: j, serverId: 'srv_orderkuota', aktif: true, adminSaja: true }));
  [['Free Fire 70 DM', 9500, 11000], ['Mobile Legends 86 DM', 19500, 22000], ['Google Play 20rb', 20000, 22000]].forEach(([n, m, j]) => db.produkSP.push({ ...sp('Voucher', 'Game', n, m, j, 'srv_orderkuota'), nama: n }));

  /* barang: aksesoris & rokok dari file Excel (harga ACC contoh) */
  const br = (kat, nama, beli, jual, stok, min = 3) => ({ id: uid(), kat, nama, hargaBeli: beli, hargaJual: jual, stok: { cpd: stok, cpc: Math.max(0, stok - 2) }, min });
  [['Charger C to Type C Redskul', 35000, 50000], ['Charger Full C to C Redskul 20W', 55000, 75000], ['Charger Micro Fullset Luna', 25000, 35000], ['Charger Mobil Redskul', 30000, 45000],
   ['Charger Redskull 2,4A', 30000, 45000], ['Charger Samsung Original', 85000, 120000], ['Flashdisk Robot 4GB', 35000, 50000], ['Flashdisk Robot 8GB', 45000, 60000],
   ['Headset Fantech ES2', 40000, 60000], ['Headset Redskul RSEW02', 25000, 40000], ['Headset Veger Tabung', 20000, 35000], ['Kabel C to C Veger', 15000, 25000], ['Batok Reborn', 20000, 30000]]
    .forEach(([n, b, j], i) => db.barang.push(br('acc', n, b, j, (i * 7) % 9)));
  [['303', 13000, 15000], ['5M', 9500, 14000], ['76 Nanas', 13800, 16000], ['76 Apel', 13700, 16000], ['76 Madu Hitam', 14000, 16000], ['Alfa', 8000, 10000], ['Aroma Royal Mango', 14750, 18000],
   ['Bahamas', 10800, 13000], ['Bolo', 8000, 10000], ['Camel 12 Btng Ungu', 19050, 22000], ['Camel Clasic Kretek', 10500, 13000], ['Boom Berry', 14300, 17000]]
    .forEach(([n, b, j], i) => db.barang.push(br('rokok', n, b, j, 4 + ((i * 5) % 12), 5)));
  [['Perdana Telkomsel', 15000, 25000], ['Perdana Indosat', 12000, 20000], ['Perdana XL', 12000, 20000], ['Perdana Tri', 10000, 18000], ['Perdana Smartfren', 10000, 18000]]
    .forEach(([n, b, j], i) => db.barang.push(br('perdana', n, b, j, 6 + i, 3)));
  /* rokok keteng: terhubung ke bungkus induk (isi 12 / 16 / 20 batang) */
  [['76 Apel', 12, 1500], ['Camel Clasic Kretek', 12, 1300], ['Bahamas', 16, 1000], ['Boom Berry', 20, 1000]].forEach(([n, isi, jual]) => {
    const ind = db.barang.find((b) => b.nama === n);
    if (ind) db.barang.push({ ...br('keteng', 'Keteng ' + n, Math.round(ind.hargaBeli / isi), jual, 0, 0), induk: ind.id, isi });
  });
  /* voucher fisik data + voucher blank (untuk voucher custom) */
  [['V.Telkomsel 1.5GB 3H', 9000, 12000], ['V.Telkomsel 4GB 1H', 7500, 10000], ['V.Smartfren 6GB 7H', 17000, 20000], ['V.Tri 5GB 4H', 12500, 15000], ['V.Axis 7GB 3H', 12000, 15000]]
    .forEach(([n, b, j], i) => db.barang.push(br('voucher', n, b, j, 3 + i, 2)));
  [['Voucher Blank Telkomsel', 1500], ['Voucher Blank XL/Axis', 1500], ['Voucher Blank Tri', 1500]]
    .forEach(([n, b]) => db.barang.push({ ...br('voucher', n, b, 0, 20, 5), blank: true }));
  db.supplier = [{ id: uid(), nama: 'Boss Nandang', hp: '', alamat: '', ket: 'Contoh supplier' }];
  [['LCD Universal 6.5"', 180000, 0], ['Baterai Universal', 60000, 0], ['Konektor Charger Type C', 15000, 0]]
    .forEach(([n, b, j]) => db.barang.push({ ...br('service', n, b, j, 4, 1), sparepart: true }));

  db.pelanggan = [
    { id: uid(), nama: 'Contoh Pelanggan', hp: '081200000000', catatan: 'Data contoh, boleh dihapus', langganan: true, akun: [{ id: uid(), jenis: 'bank', penyedia: 'BRI', nomor: '000000000000000', atasNama: 'CONTOH PELANGGAN' }, { id: uid(), jenis: 'ewallet', penyedia: 'DANA', nomor: '081200000000', atasNama: 'CONTOH' }] },
  ];

  if (withDemo) App.seedDemo(db);
  return db;
};

/* data demo 45 hari terakhir (hapus kapan saja di Pengaturan) */
App.seedDemo = (db) => {
  let s = 42;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const today = dstr();
  const kasirOf = { cpd: ['u_cpd1', 'u_cpd2'], cpc: ['u_cpc1', 'u_cpc2'] };
  const bankK = ['bri', 'bri', 'bca', 'mandiri'];
  const nominals = [50000, 100000, 150000, 200000, 300000, 500000, 750000, 1000000, 1500000, 2000000, 2500000, 3000000, 5000000];
  const feeOf = (n) => { for (const r of db.tarif.rows) if (n >= r.min && n <= r.max) return r.fee; return 40000; };
  const fisik = (o) => ({ cash: 6000000, bri: 12000000, bca: 8000000, mandiri: 6000000, allo: 1000000, seabank: 0, edc: 0, qris: 0, dana: 1000000, gopay: 1000000, ovo: 300000, shopee: 300000, srv_sagara: 1500000, srv_sinergi: 1000000, srv_orderkuota: 1000000, srv_digipos: 0, srv_sidompul: 0, srv_rita: 0, srv_isample: 0, srv_propana: 0 });

  for (let d = 45; d >= 1; d--) {
    const day = addDays(today, -d);
    const dow = new Date(day + 'T12:00:00').getDay();
    for (const o of ['cpd', 'cpc']) {
      const kasir = pick(kasirOf[o]);
      const bukaT = new Date(day + 'T08:00:00');
      const tutupT = new Date(day + 'T21:00:00');
      const trxDay = [];
      const at = () => { const t = new Date(bukaT.getTime() + rnd() * (tutupT - bukaT - 60000)); return t.toISOString(); };
      const nBank = 14 + Math.floor(rnd() * 12) + (dow === 0 || dow === 6 ? 4 : 0);
      for (let i = 0; i < nBank; i++) {
        const menu = pick(['transfer', 'transfer', 'transfer', 'tarik', 'tarik', 'setor', 'ewallet', 'ewallet']);
        const n = menu === 'ewallet' ? pick([20000, 50000, 100000, 200000]) : pick(nominals);
        const admin = menu === 'ewallet' ? (n <= 100000 ? 2000 : 3000) : feeOf(n);
        const t = { id: uid(), no: 'TRX' + day.replace(/-/g, '').slice(2) + o + i, outletId: o, kasirId: kasir, waktu: at(), menu, kat: 'admin', nominal: n, admin, modal: 0, total: n + admin, laba: admin, status: 'sukses', demo: true };
        if (menu === 'tarik') { t.kanalMasuk = pick(['bri', 'bca', 'edc']); t.kanalKeluar = 'cash'; t.total = n; }
        else if (menu === 'ewallet') { t.kanalMasuk = 'cash'; t.kanalKeluar = pick(['dana', 'gopay', 'ovo', 'shopee']); t.tujuan = { penyedia: { dana: 'DANA', gopay: 'GoPay', ovo: 'OVO', shopee: 'ShopeePay' }[t.kanalKeluar], nomor: '08xxxxxxxxxx' }; }
        else { t.kanalMasuk = 'cash'; t.kanalKeluar = pick(bankK); t.tujuan = { penyedia: pick(['BRI', 'BCA', 'Mandiri', 'BNI']), nomor: 'xxxxxxxxxx', atasNama: 'PELANGGAN' }; }
        trxDay.push(t);
      }
      const nSp = 6 + Math.floor(rnd() * 8);
      for (let i = 0; i < nSp; i++) {
        const p = pick(db.produkSP.filter((x) => !x.adminSaja));
        const menu = { Pulsa: 'pulsa', Paket: 'paket', Token: 'token', Voucher: 'voucher' }[p.jenis];
        trxDay.push({ id: uid(), no: 'SP' + day.replace(/-/g, '').slice(2) + o + i, outletId: o, kasirId: kasir, waktu: at(), menu, kat: 'sp', produkId: p.id, produkNama: p.nama, nominal: p.jual, admin: 0, modal: p.modal, total: p.jual, laba: p.jual - p.modal, kanalMasuk: pick(['cash', 'cash', 'qris']), serverId: p.serverId, sn: 'DEMO' + Math.floor(rnd() * 1e9), status: 'sukses', demo: true });
      }
      const nBr = 2 + Math.floor(rnd() * 5);
      for (let i = 0; i < nBr; i++) {
        const b = pick(db.barang.filter((x) => !x.sparepart && !x.blank && !x.induk));
        const qty = b.kat === 'rokok' ? 1 + Math.floor(rnd() * 2) : 1;
        trxDay.push({ id: uid(), no: 'BR' + day.replace(/-/g, '').slice(2) + o + i, outletId: o, kasirId: kasir, waktu: at(), menu: 'barang', kat: b.kat, items: [{ barangId: b.id, nama: b.nama, kat: b.kat, qty, harga: b.hargaJual, modal: b.hargaBeli }], nominal: b.hargaJual * qty, admin: 0, modal: b.hargaBeli * qty, total: b.hargaJual * qty, laba: (b.hargaJual - b.hargaBeli) * qty, kanalMasuk: 'cash', status: 'sukses', demo: true });
      }
      if (o === 'cpd' && rnd() < 0.6) {
        const biaya = pick([75000, 100000, 150000, 250000]);
        const part = rnd() < 0.5 ? 60000 : 0;
        trxDay.push({ id: uid(), no: 'SV' + day.replace(/-/g, '').slice(2), outletId: o, kasirId: 'u_cpd3', waktu: at(), menu: 'service', kat: 'service', service: { perangkat: pick(['Samsung A12', 'Oppo A5s', 'Redmi Note 9', 'Vivo Y12']), keluhan: pick(['Ganti baterai', 'Ganti konektor', 'Mati total', 'Software/flash']), garansi: '7 hari', teknisi: 'u_cpd3' }, items: [], nominal: biaya, admin: 0, modal: part, total: biaya, laba: biaya - part, kanalMasuk: 'cash', status: 'sukses', demo: true });
      }
      db.transaksi.push(...trxDay);
      const peng = [];
      if (rnd() < 0.25) peng.push({ id: uid(), outletId: o, kasirId: kasir, waktu: new Date(day + 'T15:00:00').toISOString(), kategori: pick(['Bensin', 'Sampah', 'Air', 'Listrik']), nominal: pick([15000, 30000, 60000]), ket: '', kanal: 'cash', demo: true });
      db.pengeluaran.push(...peng);
      const awal = fisik(o);
      const exp = { ...awal };
      trxDay.forEach((t) => App.flowsOf(t).forEach((x) => (exp[x.kanal] = (exp[x.kanal] || 0) + x.amt)));
      peng.forEach((p) => (exp.cash -= p.nominal));
      const fis = { ...exp };
      let ket = '';
      if (rnd() < 0.15) { const sel = -pick([5000, 10000, 20000, 50000]); fis.cash += sel; ket = 'Uang kembalian kurang'; }
      const selisih = sum(Object.keys(fis), (k) => fis[k] - exp[k]);
      db.shifts.push({ id: uid(), outletId: o, kasirId: kasir, buka: bukaT.toISOString(), tutup: tutupT.toISOString(), saldoAwal: awal, saldoSistem: exp, saldoFisik: fis, selisih, ket, status: 'closed', approval: selisih ? 'kekurangan' : 'ok', demo: true });
    }
    /* absensi */
    ['u_cpd1', 'u_cpd2', 'u_cpd3', 'u_cpc1', 'u_cpc2'].forEach((u) => {
      const r = rnd();
      const outlet = u.startsWith('u_cpd') ? 'cpd' : 'cpc';
      if (dow === 1 && u.endsWith('2')) return; /* libur mingguan */
      if (r < 0.04) { db.absensi.push({ id: uid(), userId: u, outletId: outlet, tanggal: day, status: pick(['izin', 'sakit']), ket: 'Contoh', demo: true }); return; }
      const late = r > 0.88;
      const masuk = `${day}T0${late ? 8 : 7}:${late ? pad(15 + Math.floor(rnd() * 30)) : pad(40 + Math.floor(rnd() * 19))}:00`;
      db.absensi.push({ id: uid(), userId: u, outletId: outlet, tanggal: day, masuk: new Date(masuk).toISOString(), pulang: new Date(day + 'T21:05:00').toISOString(), status: late ? 'telat' : 'hadir', jarak: Math.floor(rnd() * 40), demo: true });
    });
  }
  db.kasbon.push({ id: uid(), userId: 'u_cpc1', tanggal: addDays(today, -6), nominal: 100000, ket: 'Kasbon (contoh)', demo: true });
};
