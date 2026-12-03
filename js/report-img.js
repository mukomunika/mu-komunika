/* Laporan bergambar (PNG) untuk dikirim ke WhatsApp:
   - LAPORAN HARIAN      : ringkasan 1 hari (omset, laba, BRILink, aset, dana keluar, terlaris)
   - LAPORAN DOKUMEN RESMI: rincian per kategori untuk rentang tanggal (PPOB, barang, BRILink, service)
   Tampilannya seperti dokumen PDF, tetapi berupa gambar sehingga bisa langsung dibagikan. */
'use strict';
(() => {
  const OPEX_EXCL = ['Gaji karyawan', 'Kasbon karyawan', 'Pembelian stok'];
  const n0 = (v) => fmtNum(Math.round(v || 0));
  const R$ = (v) => (v < 0 ? '-Rp ' : 'Rp ') + n0(Math.abs(v));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const outsOf = (outlet) => (App.outletsOf(outlet));
  /* kelompok omset: BRILink dihitung dari jasa admin (bukan nominal transfer) */
  const grupOf = (l) => (l.kat === 'admin' ? 'brilink' : l.kat === 'sp' ? 'ppob' : l.kat === 'service' ? 'service' : 'fisik');
  const GRUP = { fisik: ['Fisik', '#F0932B'], ppob: ['PPOB', '#2F80ED'], brilink: ['BRILink', '#27AE60'], service: ['Service', '#9B51E0'] };
  const omzetOf = (l) => (l.kat === 'admin' ? l.t.admin || 0 : l.omzet);

  /* ---------- gaya dokumen (selalu terang) ---------- */
  const CSS = `
  .lr{width:820px;background:#fff;color:#1d2433;font-family:"Segoe UI",Arial,sans-serif;font-size:11px;line-height:1.35;padding:30px 34px 26px;box-sizing:border-box}
  .lr *{box-sizing:border-box}
  .lr-h{display:flex;gap:14px;align-items:center;padding-bottom:12px;border-bottom:3px solid #1d2433}
  .lr-h img{width:58px;height:58px;object-fit:cover;border-radius:10px}
  .lr-h b{display:block;font-size:20px;font-weight:800;letter-spacing:.2px}
  .lr-h span{display:block;font-size:10.5px;color:#556}
  .lr-ti{text-align:center;margin:16px 0 14px}
  .lr-ti b{display:block;font-size:17px;font-weight:800;letter-spacing:.6px}
  .lr-ti span{font-size:10px;color:#667}
  .lr-sec{font-size:12px;font-weight:800;letter-spacing:.4px;margin:18px 0 8px;padding-bottom:4px;border-bottom:1.5px solid #e3e6ec}
  .lr-row{display:flex;gap:8px}
  .lr-date{width:84px;border:1.5px solid #1d2433;border-radius:10px;text-align:center;padding:6px 0;flex:none}
  .lr-date b{display:block;font-size:30px;font-weight:800;line-height:1.1}
  .lr-date span{font-size:9px;font-weight:700}
  .lr-box{flex:1;border:1px solid #e3e6ec;border-radius:10px;padding:8px 10px}
  .lr-box small{display:block;font-size:8.5px;font-weight:800;letter-spacing:.4px;color:#556;text-transform:uppercase}
  .lr-box b{display:block;font-size:15px;font-weight:800;margin-top:3px}
  .lr-box i{display:block;font-style:normal;font-size:8.5px;color:#889;margin-top:2px}
  .lr-box.g{background:#EEF9F1;border-color:#BFE5CB}.lr-box.g b{color:#1E8A4C}
  .lr-box.r{background:#FDEEEE;border-color:#F3C2C2}.lr-box.r b{color:#C0392B}
  .lr-box.o b{color:#E67E22}
  .lr-big{margin-top:8px;border:1.5px solid #1E8A4C;background:#F2FBF5;border-radius:10px;text-align:center;padding:8px}
  .lr-big b{font-size:22px;font-weight:800;color:#1E8A4C}
  .lr-big div{font-size:9px;color:#1E6B3D;margin-top:3px}
  .lr-viz{display:flex;gap:16px;align-items:center;justify-content:space-around}
  .lr-dn{display:flex;align-items:center;gap:10px}
  .lr-lg div{font-size:9.5px;margin:3px 0;white-space:nowrap}
  .lr-lg i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:5px;vertical-align:-1px}
  .lr-q{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
  .lr-q .c{border:1px solid #e3e6ec;border-radius:10px;padding:8px 10px}
  .lr-q .c>b{display:block;text-align:center;font-size:10px;letter-spacing:.4px;margin-bottom:5px}
  .lr-q .c div{display:flex;justify-content:space-between;font-size:9.5px;margin:2px 0}
  .lr-q .c.t{background:#EEF6FF;border-color:#C7DDF7}.lr-q .c.t>b{color:#1F6FB2}
  .lr-q .c.k{background:#F1F3FF;border-color:#D0D5F5}.lr-q .c.k>b{color:#3F4BB0}
  .lr-q .c.e{background:#F7EEFB;border-color:#E2CDEB}.lr-q .c.e>b{color:#8E44AD}
  .lr-q .c.p{background:#EEF9F1;border-color:#BFE5CB}.lr-q .c.p>b{color:#1E8A4C}
  .lr-q .c.p .v{font-size:17px;font-weight:800;color:#1E8A4C;text-align:center;display:block}
  .lr-2{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}
  table.lr-t{width:100%;border-collapse:collapse}
  .lr-t th{background:#F3F5F8;font-size:8.5px;font-weight:800;letter-spacing:.3px;text-transform:uppercase;text-align:left;padding:5px 6px;border:1px solid #e3e6ec}
  .lr-t td{font-size:9.5px;padding:4px 6px;border:1px solid #edf0f4;vertical-align:top}
  .lr-t td.n,.lr-t th.n{text-align:right;white-space:nowrap}
  .lr-t tr.tot td{font-weight:800;background:#F7F8FA}
  .lr-t td.up{color:#1E8A4C;font-weight:700}
  .lr-t td.dn{color:#C0392B;font-weight:700}
  .lr-t td.blue{color:#1F6FB2;font-weight:800}
  .lr-band{display:flex;justify-content:space-between;align-items:center;color:#fff;font-weight:800;font-size:11px;padding:6px 10px;border-radius:6px 6px 0 0;margin-top:16px}
  .lr-band span{font-size:9.5px;font-weight:700}
  .lr-band.or{background:#E8963A}.lr-band.bl{background:#3B6FB6}.lr-band.gr{background:#2E8B57}.lr-band.pu{background:#8E5BA8}.lr-band.dk{background:#34495E}
  .lr-sub{font-weight:800;font-size:11px;margin:8px 0 4px;color:#3B6FB6}
  .lr-foot{text-align:center;font-size:8.5px;color:#99a;margin-top:18px}
  .lr-sum{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px}
  `;
  const head = (logo, outlet) => {
    const T = App.tokoInfo(outlet);
    return `<div class="lr-h"><img src="${logo}" alt=""><div><b>${esc(T.nama.toUpperCase())}</b><span>${esc(T.alamat || '')}</span>${T.hp ? `<span>Telp/WhatsApp: ${esc(T.hp)}</span>` : ''}</div></div>`;
  };
  /* donut SVG sederhana (tanpa teks di dalam) */
  const donut = (parts, center) => {
    const tot = sum(parts, (p) => Math.max(0, p.v)), r = 34, c = 2 * Math.PI * r;
    let off = 0;
    const segs = tot ? parts.filter((p) => p.v > 0).map((p) => { const len = (p.v / tot) * c; const s = `<circle r="${r}" cx="45" cy="45" fill="none" stroke="${p.w}" stroke-width="16" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-off}" transform="rotate(-90 45 45)"/>`; off += len; return s; }).join('') : `<circle r="${r}" cx="45" cy="45" fill="none" stroke="#e3e6ec" stroke-width="16"/>`;
    return `<div class="lr-dn"><svg width="90" height="90" viewBox="0 0 90 90">${segs}<text x="45" y="48" text-anchor="middle" font-size="9" font-weight="700" fill="#556">${esc(center)}</text></svg>
      <div class="lr-lg">${parts.map((p) => `<div><i style="background:${p.w}"></i>${esc(p.n)}: <b>${pct(p.v, tot)}%</b> (${R$(p.v)})</div>`).join('')}</div></div>`;
  };

  /* ================= LAPORAN HARIAN ================= */
  App.laporanHarianHTML = async (outlet, tgl) => {
    const logo = await App.logoDataURL(outlet);
    const R = App.report({ d1: tgl, d2: tgl, outlet });
    const L = R.lines;
    const by = (g) => L.filter((l) => grupOf(l) === g);
    const keys = Object.keys(GRUP).filter((g) => g !== 'service' || by(g).length);
    const omzet = sum(L, omzetOf), laba = sum(L, (l) => l.laba);
    const opsList = R.peng.filter((p) => !OPEX_EXCL.includes(p.kategori));
    const ops = sum(opsList, (p) => p.nominal);
    const bank = (m) => R.trx.filter((t) => t.menu === m);
    const vol = (m) => sum(bank(m), (t) => t.nominal);
    const labaBank = sum(L.filter((l) => l.kat === 'admin'), (l) => l.laba);
    const modal = sum(L.filter((l) => l.kat !== 'admin'), (l) => l.omzet - l.laba);
    const d = new Date(tgl + 'T12:00:00');
    /* aset per kanal (saldo saat ini) & stok */
    const sal = {};
    outsOf(outlet).forEach((o) => { const s = App.saldoNow(o.id).saldo; Object.entries(s).forEach(([k, v]) => (sal[k] = (sal[k] || 0) + v)); });
    const digital = App.kanalAktif().filter((k) => k.tipe !== 'cash');
    const totDigital = sum(digital, (k) => sal[k.id] || 0);
    const stokVal = sum(DB.barang, (b) => sum(outsOf(outlet), (o) => Math.max(0, b.stok[o.id] || 0) * (App.hargaAktif(b, o.id).modal || 0)));
    const stokQty = sum(DB.barang, (b) => sum(outsOf(outlet), (o) => Math.max(0, b.stok[o.id] || 0)));
    const [a, b] = App.isoRange(tgl, tgl);
    const pb = DB.pembelian.filter((p) => App.inScope(p.outletId, outlet) && p.waktu >= a && p.waktu <= b);
    const laris = Object.values(groupBy(L.filter((l) => l.t.items && !l.ppob && l.kat !== 'sp'), (l) => l.nama)).map((ls) => ({ nama: ls[0].nama, qty: sum(ls, (l) => l.qty), omzet: sum(ls, (l) => l.omzet), laba: sum(ls, (l) => l.laba) })).sort((x, y) => y.qty - x.qty || y.omzet - x.omzet).slice(0, 12);
    return `<div class="lr"><style>${CSS}</style>${head(logo, outlet)}
      <div class="lr-ti"><b>LAPORAN HARIAN</b><span>Periode: ${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()} · ${esc(App.outletName(outlet))} · Dicetak: ${fmtTglJam(new Date().toISOString())}</span></div>
      <div class="lr-sec">RINGKASAN HARI INI</div>
      <div class="lr-row"><div class="lr-date"><b>${pad(d.getDate())}</b><span>${BULAN[d.getMonth()].slice(0, 3).toUpperCase()} ${d.getFullYear()}</span></div>
        <div class="lr-box"><small>Total omset</small><b>${R$(omzet)}</b><i>Pemasukan kotor</i></div>
        <div class="lr-box o"><small>Laba kotor</small><b>${R$(laba)}</b><i>Margin produk & jasa</i></div>
        <div class="lr-box r"><small>Beban OPS</small><b>(${R$(ops)})</b><i>Biaya toko / harian</i></div>
        <div class="lr-box g"><small>Laba bersih</small><b>${R$(laba - ops)}</b><i>Net profit</i></div></div>
      <div class="lr-big"><b>${R$(omzet + vol('transfer') + vol('tarik') + vol('gestun'))}</b><div>• Modal: ${R$(modal)} &nbsp; • Jualan: ${R$(sum(L.filter((l) => l.kat !== 'admin'), (l) => l.omzet))} &nbsp; • TF BRILink: ${R$(vol('transfer'))} &nbsp; • Tarik tunai: ${R$(vol('tarik'))} &nbsp; • Gesek EDC: ${R$(vol('gestun'))}</div></div>
      <div class="lr-sec">VISUALISASI OMSET VS PROFIT</div>
      <div class="lr-viz">${donut(keys.map((g) => ({ n: GRUP[g][0], w: GRUP[g][1], v: sum(by(g), omzetOf) })), 'OMSET')}${donut(keys.map((g) => ({ n: GRUP[g][0], w: GRUP[g][1], v: Math.max(0, sum(by(g), (l) => l.laba)) })), 'LABA')}</div>
      <div class="lr-sec">ANALISA BRILINK (TF, TARIK &amp; EDC)</div>
      <div class="lr-q"><div class="c t"><b>TRANSFER</b><div><span>Frekuensi</span><b>${bank('transfer').length} kali</b></div><div><span>Volume</span><b>${R$(vol('transfer'))}</b></div></div>
        <div class="c k"><b>TARIK TUNAI</b><div><span>Frekuensi</span><b>${bank('tarik').length} kali</b></div><div><span>Volume</span><b>${R$(vol('tarik'))}</b></div></div>
        <div class="c e"><b>GESEK EDC</b><div><span>Frekuensi</span><b>${bank('gestun').length} kali</b></div><div><span>Volume</span><b>${R$(vol('gestun'))}</b></div></div>
        <div class="c p"><b>PROFIT TOTAL</b><span class="v">+${R$(labaBank)}</span><div><span>Jasa admin</span><b>${R$(sum(R.trx.filter((t) => menuById(t.menu).kat === 'admin'), (t) => t.admin))}</b></div></div></div>
      <div class="lr-sec">POSISI ASET &amp; PIUTANG</div>
      <div class="lr-2"><table class="lr-t"><thead><tr><th>Aset digital (bank, server &amp; e-wallet)</th><th class="n">Nominal</th></tr></thead><tbody>${digital.map((k) => `<tr><td>${esc(k.nama)}</td><td class="n">${R$(sal[k.id] || 0)}</td></tr>`).join('')}<tr class="tot"><td>TOTAL DIGITAL</td><td class="n">${R$(totDigital)}</td></tr></tbody></table>
        <table class="lr-t"><thead><tr><th>Aset fisik &amp; kas</th><th class="n">Nominal</th></tr></thead><tbody><tr><td>Produk &amp; aksesori (${n0(stokQty)} pcs)</td><td class="n">${R$(stokVal)}</td></tr><tr><td>Kas laci (tunai)</td><td class="n">${R$(sal.cash || 0)}</td></tr><tr><td>Hutang ke supplier</td><td class="n">(${R$(sum(DB.pembelian.filter((p) => App.inScope(p.outletId, outlet) && p.status === 'hutang'), (p) => p.total))})</td></tr><tr class="tot"><td>TOTAL FISIK + KAS</td><td class="n">${R$(stokVal + (sal.cash || 0))}</td></tr></tbody></table></div>
      <div class="lr-sec">RINCIAN ALIRAN DANA KELUAR</div>
      <div class="lr-2"><table class="lr-t"><thead><tr><th colspan="2">A. Operasional (beban toko)</th></tr><tr><th>Keterangan</th><th class="n">Nominal</th></tr></thead><tbody>${opsList.map((p) => `<tr><td>${esc(p.kategori)}${p.ket ? ' — ' + esc(p.ket) : ''}<br><span style="color:#889">${esc(App.kanalNama(p.kanal || 'cash'))}</span></td><td class="n dn">${R$(p.nominal)}</td></tr>`).join('') || '<tr><td colspan="2" style="text-align:center;color:#99a">Nihil</td></tr>'}<tr class="tot"><td>SUBTOTAL OPS</td><td class="n">(${R$(ops)})</td></tr></tbody></table>
        <table class="lr-t"><thead><tr><th colspan="2">B. Belanja modal / restock</th></tr><tr><th>Keterangan</th><th class="n">Nominal</th></tr></thead><tbody>${pb.map((p) => `<tr><td>${esc(p.items.slice(0, 2).map((i) => i.nama).join(', '))}${p.items.length > 2 ? ` (+${p.items.length - 2})` : ''}<br><span style="color:#889">${esc((DB.supplier.find((s) => s.id === p.supplierId) || {}).nama || '-')} · ${p.status === 'hutang' ? 'belum dibayar' : p.kanal === LUAR ? 'uang pribadi' : 'lunas'}</span></td><td class="n">${R$(p.total)}</td></tr>`).join('') || '<tr><td colspan="2" style="text-align:center;color:#99a">Nihil</td></tr>'}<tr class="tot"><td>SUBTOTAL MODAL</td><td class="n">${R$(sum(pb, (p) => p.total))}</td></tr></tbody></table></div>
      <div class="lr-sec">BARANG TERLARIS HARI INI</div>
      <table class="lr-t"><thead><tr><th>Nama produk</th><th class="n">Qty</th><th class="n">Omset</th><th class="n">Profit</th></tr></thead><tbody>${laris.map((x) => `<tr><td>${esc(x.nama)}</td><td class="n">${n0(x.qty)}</td><td class="n">${R$(x.omzet)}</td><td class="n up">${R$(x.laba)}</td></tr>`).join('') || '<tr><td colspan="4" style="text-align:center;color:#99a">Belum ada penjualan barang</td></tr>'}</tbody></table>
      <div class="lr-foot">Dibuat oleh MU Komunika ERP · ${esc(App.user().nama)} · ${fmtTglJam(new Date().toISOString())}</div></div>`;
  };

  /* ================= LAPORAN DOKUMEN RESMI ================= */
  App.laporanResmiHTML = async (outlet, d1, d2) => {
    const logo = await App.logoDataURL(outlet);
    const R = App.report({ d1, d2, outlet });
    const L = R.lines;
    const namaOf = (l) => l.nama || l.t.produkNama || menuById(l.t.menu).nama;
    /* 1. PPOB & produk digital */
    const pp = Object.values(groupBy(L.filter((l) => l.kat === 'sp'), (l) => namaOf(l).toUpperCase())).map((ls) => { const q = sum(ls, (l) => l.qty), om = sum(ls, (l) => l.omzet), lb = sum(ls, (l) => l.laba); return { nama: namaOf(ls[0]), q, modal: (om - lb) / (q || 1), om, lb }; }).sort((a, b) => b.om - a.om);
    /* 2. barang per kategori */
    const bar = groupBy(L.filter((l) => l.t.items && !['sp', 'admin', 'service'].includes(l.kat)), (l) => l.kat);
    const katSec = Object.entries(bar).sort((a, b) => sum(b[1], (l) => l.omzet) - sum(a[1], (l) => l.omzet)).map(([k, ls], i) => {
      const rows = Object.values(groupBy(ls, (l) => namaOf(l))).map((g) => { const q = sum(g, (l) => l.qty), om = sum(g, (l) => l.omzet), lb = sum(g, (l) => l.laba); return { nama: namaOf(g[0]), q, ms: (om - lb) / (q || 1), tm: om - lb, hj: om / (q || 1), om, lb }; }).sort((a, b) => b.q - a.q);
      const q = sum(rows, (r) => r.q), om = sum(rows, (r) => r.om), lb = sum(rows, (r) => r.lb);
      return `<div class="lr-band bl">2.${i + 1}. KATEGORI: ${esc(katNama(k).toUpperCase())}<span>${n0(q)} pcs terjual · margin ${pct(lb, om)}%</span></div>
        <table class="lr-t"><thead><tr><th style="width:26px">No</th><th>Nama produk / barang</th><th class="n">Qty</th><th class="n">Modal satuan</th><th class="n">Total modal</th><th class="n">Harga jual</th><th class="n">Total omset</th><th class="n">Laba</th></tr></thead><tbody>
        ${rows.map((r, x) => `<tr><td>${x + 1}</td><td>${esc(r.nama.toUpperCase())}</td><td class="n">${n0(r.q)}</td><td class="n">${R$(r.ms)}</td><td class="n">${R$(r.tm)}</td><td class="n">${R$(r.hj)}</td><td class="n blue">${R$(r.om)}</td><td class="n ${r.lb < 0 ? 'dn' : 'up'}">${r.lb < 0 ? '' : '+'}${R$(r.lb)}</td></tr>`).join('')}
        <tr class="tot"><td colspan="2">SUBTOTAL ${esc(katNama(k).toUpperCase())}</td><td class="n">${n0(q)}</td><td></td><td class="n">${R$(om - lb)}</td><td></td><td class="n">${R$(om)}</td><td class="n up">+${R$(lb)}</td></tr></tbody></table>`;
    }).join('');
    /* 3. BRILink & bank */
    const bk = R.trx.filter((t) => menuById(t.menu).kat === 'admin').sort((a, b) => a.waktu.localeCompare(b.waktu));
    /* 4. service */
    const sv = R.trx.filter((t) => t.menu === 'service');
    const tot = (ls) => ({ om: sum(ls, omzetOf), lb: sum(ls, (l) => l.laba) });
    const tP = tot(L.filter((l) => l.kat === 'sp')), tB = tot(L.filter((l) => l.t.items && !['sp', 'admin', 'service'].includes(l.kat))), tK = tot(L.filter((l) => l.kat === 'admin')), tS = tot(L.filter((l) => l.kat === 'service'));
    return `<div class="lr"><style>${CSS}</style>${head(logo, outlet)}
      <div class="lr-ti"><b>LAPORAN DOKUMEN RESMI</b><span>Periode: ${fmtTgl(d1 + 'T12:00:00')}${d1 !== d2 ? ' – ' + fmtTgl(d2 + 'T12:00:00') : ''} · ${esc(App.outletName(outlet))} · Dicetak: ${fmtTglJam(new Date().toISOString())}</span></div>
      <div class="lr-sum"><div class="lr-box"><small>Total omset</small><b>${R$(tP.om + tB.om + tK.om + tS.om)}</b><i>${n0(R.trx.length)} transaksi</i></div><div class="lr-box g"><small>Total laba</small><b>${R$(tP.lb + tB.lb + tK.lb + tS.lb)}</b><i>Setelah potongan admin</i></div><div class="lr-box o"><small>Margin</small><b>${pct(tP.lb + tB.lb + tK.lb + tS.lb, tP.om + tB.om + tK.om + tS.om)}%</b><i>Laba ÷ omset</i></div></div>
      <div class="lr-band or">1. PPOB &amp; PRODUK DIGITAL (PULSA / DATA / TOKEN)<span>margin ${pct(tP.lb, tP.om)}%</span></div>
      <table class="lr-t"><thead><tr><th>Nama produk digital</th><th class="n">Qty</th><th class="n">Modal satuan</th><th class="n">Total omset</th><th class="n">Laba</th></tr></thead><tbody>
      ${pp.map((r) => `<tr><td>${esc(r.nama.toUpperCase())}</td><td class="n">${n0(r.q)}</td><td class="n">${R$(r.modal)}</td><td class="n">${R$(r.om)}</td><td class="n ${r.lb < 0 ? 'dn' : 'up'}">${r.lb < 0 ? '' : '+'}${R$(r.lb)}</td></tr>`).join('') || '<tr><td colspan="5" style="text-align:center;color:#99a">Nihil</td></tr>'}
      <tr class="tot"><td>TOTAL PPOB</td><td class="n">${n0(sum(pp, (r) => r.q))}</td><td></td><td class="n">${R$(tP.om)}</td><td class="n up">+${R$(tP.lb)}</td></tr></tbody></table>
      <div class="lr-sec" style="margin-top:20px">2. BARANG FISIK PER KATEGORI</div>
      ${katSec || '<p style="color:#99a;text-align:center">Nihil</p>'}
      <div class="lr-band gr">3. BRILINK / BANK (TRANSFER · TARIK · GESEK)<span>${bk.length} transaksi · laba ${R$(tK.lb)}</span></div>
      <table class="lr-t"><thead><tr><th style="width:26px">No</th><th>Waktu</th><th>Jenis</th><th>Keterangan</th><th class="n">Nominal</th><th class="n">Jasa</th><th class="n">Potongan</th><th class="n">Laba</th></tr></thead><tbody>
      ${bk.map((t, x) => `<tr><td>${x + 1}</td><td>${fmtTglJam(t.waktu)}</td><td>${esc(menuById(t.menu).nama)}${t.adminVia ? `<br><span style="color:#889">${esc(App.viaNama(t))}</span>` : ''}</td><td>${esc(App.trxKet(t) || '-')}<br><span style="color:#889">${esc(App.kanalNama(App.kanalAsetTrx(t) || t.kanalMasuk))}</span></td><td class="n">${R$(t.nominal)}</td><td class="n">${R$(t.admin)}</td><td class="n dn">${t.biayaBank ? '(' + R$(t.biayaBank) + ')' : '-'}</td><td class="n up">${R$(t.laba)}</td></tr>`).join('') || '<tr><td colspan="8" style="text-align:center;color:#99a">Nihil</td></tr>'}
      <tr class="tot"><td colspan="4">TOTAL BRILINK</td><td class="n">${R$(sum(bk, (t) => t.nominal))}</td><td class="n">${R$(sum(bk, (t) => t.admin))}</td><td class="n">(${R$(sum(bk, (t) => t.biayaBank || 0))})</td><td class="n up">${R$(tK.lb)}</td></tr></tbody></table>
      ${sv.length ? `<div class="lr-band pu">4. SERVICE HP<span>${sv.length} nota · laba ${R$(tS.lb)}</span></div><table class="lr-t"><thead><tr><th>Waktu</th><th>Perangkat / tindakan</th><th class="n">Biaya</th><th class="n">Sparepart</th><th class="n">Laba</th></tr></thead><tbody>${sv.map((t) => `<tr><td>${fmtTglJam(t.waktu)}</td><td>${esc((t.service || {}).perangkat || '-')}<br><span style="color:#889">${esc((t.service || {}).tindakan || '')}</span></td><td class="n">${R$(t.total)}</td><td class="n">${R$(t.modal)}</td><td class="n up">${R$(t.laba)}</td></tr>`).join('')}</tbody></table>` : ''}
      <div class="lr-band dk">RINGKASAN</div>
      <table class="lr-t"><thead><tr><th>Bagian</th><th class="n">Omset</th><th class="n">Laba</th><th class="n">Margin</th></tr></thead><tbody>
        ${[['PPOB & produk digital', tP], ['Barang fisik', tB], ['BRILink / bank (jasa admin)', tK], ['Service HP', tS]].filter(([, x]) => x.om || x.lb).map(([nm, x]) => `<tr><td>${nm}</td><td class="n">${R$(x.om)}</td><td class="n up">${R$(x.lb)}</td><td class="n">${pct(x.lb, x.om)}%</td></tr>`).join('')}
        <tr class="tot"><td>TOTAL</td><td class="n">${R$(tP.om + tB.om + tK.om + tS.om)}</td><td class="n">${R$(tP.lb + tB.lb + tK.lb + tS.lb)}</td><td class="n">${pct(tP.lb + tB.lb + tK.lb + tS.lb, tP.om + tB.om + tK.om + tS.om)}%</td></tr></tbody></table>
      <div class="lr-foot">Dokumen dibuat otomatis oleh MU Komunika ERP · ${esc(App.user().nama)} · ${fmtTglJam(new Date().toISOString())}</div></div>`;
  };

  /* ---------- HTML → PNG (tanpa pustaka luar: SVG foreignObject → canvas) ---------- */
  App.htmlToPNG = async (html) => {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-12000px;top:0;pointer-events:none;';
    host.innerHTML = html;
    document.body.appendChild(host);
    const root = host.firstElementChild;
    await Promise.all([...root.querySelectorAll('img')].map((im) => (im.complete ? 1 : new Promise((r) => { im.onload = im.onerror = r; }))));
    const W = root.offsetWidth, H = root.scrollHeight;
    const xml = new XMLSerializer().serializeToString(root);
    host.remove();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">${xml}</foreignObject></svg>`;
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const sc = Math.max(1, Math.min(2, 30000 / H));
    const c = document.createElement('canvas');
    c.width = Math.round(W * sc); c.height = Math.round(H * sc);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.scale(sc, sc); g.drawImage(img, 0, 0);
    return new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
  };


  /* ================= LAPORAN OMSET, MODAL & PROFIT ================= */
  const CSS2 = `
  .lp-hero{display:grid;grid-template-columns:1fr 1fr 1.25fr;gap:10px;margin-top:6px}
  .lp-k{border-radius:14px;padding:14px 16px;color:#fff;position:relative;overflow:hidden}
  .lp-k small{display:block;font-size:9.5px;font-weight:800;letter-spacing:.14em;opacity:.9}
  .lp-k b{display:block;font-size:24px;font-weight:900;margin-top:6px;letter-spacing:-.3px;font-family:Consolas,"JetBrains Mono",monospace}
  .lp-k i{display:block;font-style:normal;font-size:9.5px;margin-top:4px;opacity:.9}
  .lp-k.om{background:linear-gradient(135deg,#2F6FDB,#1D4FA8)}
  .lp-k.md{background:linear-gradient(135deg,#F08A24,#C9650A)}
  .lp-k.pf{background:linear-gradient(135deg,#1E9E5A,#13703E)}
  .lp-k.pf b{font-size:28px}
  .lp-k:after{content:"";position:absolute;right:-18px;bottom:-26px;width:90px;height:90px;border-radius:50%;background:rgba(255,255,255,.12)}
  .lp-eq{display:flex;align-items:center;justify-content:center;gap:10px;margin:10px 0 4px;font-size:11px;color:#556;font-weight:700}
  .lp-eq b{color:#1d2433;font-family:Consolas,monospace}
  .lp-bar{height:8px;border-radius:4px;background:#EEF1F5;overflow:hidden;min-width:70px}
  .lp-bar i{display:block;height:100%;border-radius:4px}
  .lp-net{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}
  .lp-net .lr-box b{font-size:14px}
  .lp-final{margin-top:10px;border-radius:12px;background:#1d2433;color:#fff;display:flex;justify-content:space-between;align-items:center;padding:12px 16px}
  .lp-final span{font-size:11px;font-weight:800;letter-spacing:.12em}
  .lp-final b{font-size:22px;font-family:Consolas,monospace}
  .lp-final.neg{background:#8E1B1B}
  `;
  App.laporanProfitHTML = async (outlet, d1, d2) => {
    const logo = await App.logoDataURL(outlet);
    const R = App.report({ d1, d2, outlet });
    const L = R.lines;
    const modalOf = (l) => omzetOf(l) - l.laba;
    const T = (ls) => ({ n: new Set(ls.map((l) => l.t)).size, om: sum(ls, omzetOf), md: sum(ls, modalOf), lb: sum(ls, (l) => l.laba) });
    const all = T(L);
    /* per bagian */
    const fisik = groupBy(L.filter((l) => !['sp', 'admin', 'service'].includes(l.kat)), (l) => l.kat);
    const bagian = [
      ['PPOB & produk digital', '#2F80ED', L.filter((l) => l.kat === 'sp')],
      ...Object.entries(fisik).map(([k, ls]) => [katNama(k), (KATEGORI.find((x) => x.id === k) || {}).warna || '#F0932B', ls]),
      ['BRILink / bank (jasa admin)', '#27AE60', L.filter((l) => l.kat === 'admin')],
      ['Service HP (bagian toko 50%)', '#9B51E0', L.filter((l) => l.kat === 'service')],
    ].map(([nm, w, ls]) => ({ nm, w, ...T(ls) })).filter((x) => x.n);
    const maxLb = Math.max(1, ...bagian.map((x) => Math.max(0, x.lb)));
    /* per hari */
    const perHari = groupBy(L, (l) => dstr(new Date(l.t.waktu)));
    const hari = Object.keys(perHari).sort().map((d) => ({ d, ...T(perHari[d]) }));
    /* produk paling untung */
    const namaOf = (l) => l.nama || l.t.produkNama || menuById(l.t.menu).nama;
    const top = Object.values(groupBy(L.filter((l) => l.kat !== 'admin'), (l) => namaOf(l).toUpperCase())).map((ls) => ({ nama: namaOf(ls[0]), q: sum(ls, (l) => l.qty || 1), ...T(ls) })).sort((a, b) => b.lb - a.lb).slice(0, 10);
    /* beban & laba bersih */
    const opsList = R.peng.filter((p) => !OPEX_EXCL.includes(p.kategori));
    const ops = sum(opsList, (p) => p.nominal);
    const beban = sum(outsOf(outlet), (o) => sum(Object.values(App.bebanRekap(o.id, d1, d2))));
    const bersih = all.lb - ops - beban;
    const per = `${fmtTgl(d1 + 'T12:00:00')}${d1 !== d2 ? ' – ' + fmtTgl(d2 + 'T12:00:00') : ''}`;
    return `<div class="lr"><style>${CSS}${CSS2}</style>${head(logo, outlet)}
      <div class="lr-ti"><b>LAPORAN OMSET, MODAL &amp; PROFIT</b><span>Periode: ${per} · ${esc(App.outletName(outlet))} · ${n0(all.n)} transaksi · Dicetak: ${fmtTglJam(new Date().toISOString())}</span></div>
      <div class="lp-hero">
        <div class="lp-k om"><small>TOTAL OMSET</small><b>${R$(all.om)}</b><i>Penjualan + jasa admin BRILink</i></div>
        <div class="lp-k md"><small>TOTAL MODAL</small><b>${R$(all.md)}</b><i>HPP barang, saldo server, potongan bank</i></div>
        <div class="lp-k pf"><small>TOTAL PROFIT</small><b>${R$(all.lb)}</b><i>Margin ${pct(all.lb, all.om)}% dari omset</i></div></div>
      <div class="lp-eq"><span>Omset</span><b>${R$(all.om)}</b><span>−</span><span>Modal</span><b>${R$(all.md)}</b><span>=</span><span>Profit</span><b style="color:#1E8A4C">${R$(all.lb)}</b></div>
      <div class="lr-sec">1. RINCIAN PER BAGIAN</div>
      <table class="lr-t"><thead><tr><th>Bagian / kategori</th><th class="n">Trx</th><th class="n">Omset</th><th class="n">Modal</th><th class="n">Profit</th><th class="n">Margin</th><th style="width:110px">Kontribusi profit</th></tr></thead><tbody>
        ${bagian.map((x) => `<tr><td><i style="display:inline-block;width:9px;height:9px;border-radius:2px;background:${x.w};margin-right:6px"></i><b>${esc(x.nm)}</b></td><td class="n">${n0(x.n)}</td><td class="n blue">${R$(x.om)}</td><td class="n">${R$(x.md)}</td><td class="n ${x.lb < 0 ? 'dn' : 'up'}">${R$(x.lb)}</td><td class="n">${pct(x.lb, x.om)}%</td><td><div class="lp-bar"><i style="width:${Math.max(2, (Math.max(0, x.lb) / maxLb) * 100)}%;background:${x.w}"></i></div></td></tr>`).join('') || '<tr><td colspan="7" style="text-align:center;color:#99a">Belum ada transaksi</td></tr>'}
        <tr class="tot"><td>TOTAL</td><td class="n">${n0(all.n)}</td><td class="n">${R$(all.om)}</td><td class="n">${R$(all.md)}</td><td class="n">${R$(all.lb)}</td><td class="n">${pct(all.lb, all.om)}%</td><td></td></tr></tbody></table>
      ${hari.length > 1 ? `<div class="lr-sec">2. REKAP HARIAN</div>
      <table class="lr-t"><thead><tr><th>Tanggal</th><th class="n">Trx</th><th class="n">Omset</th><th class="n">Modal</th><th class="n">Profit</th><th class="n">Margin</th></tr></thead><tbody>
        ${hari.map((h) => { const dd = new Date(h.d + 'T12:00:00'); return `<tr><td>${HARI[dd.getDay()].slice(0, 3)}, ${fmtTgl(h.d + 'T12:00:00')}</td><td class="n">${n0(h.n)}</td><td class="n blue">${R$(h.om)}</td><td class="n">${R$(h.md)}</td><td class="n ${h.lb < 0 ? 'dn' : 'up'}">${R$(h.lb)}</td><td class="n">${pct(h.lb, h.om)}%</td></tr>`; }).join('')}
        <tr class="tot"><td>TOTAL ${hari.length} HARI</td><td class="n">${n0(all.n)}</td><td class="n">${R$(all.om)}</td><td class="n">${R$(all.md)}</td><td class="n">${R$(all.lb)}</td><td class="n">${pct(all.lb, all.om)}%</td></tr></tbody></table>` : ''}
      <div class="lr-sec">${hari.length > 1 ? 3 : 2}. 10 PRODUK / JASA PALING MENGUNTUNGKAN</div>
      <table class="lr-t"><thead><tr><th style="width:26px">No</th><th>Nama</th><th class="n">Qty</th><th class="n">Omset</th><th class="n">Modal</th><th class="n">Profit</th></tr></thead><tbody>
        ${top.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.nama.toUpperCase())}</td><td class="n">${n0(x.q)}</td><td class="n">${R$(x.om)}</td><td class="n">${R$(x.md)}</td><td class="n up">${R$(x.lb)}</td></tr>`).join('') || '<tr><td colspan="6" style="text-align:center;color:#99a">Nihil</td></tr>'}</tbody></table>
      <div class="lr-sec">${hari.length > 1 ? 4 : 3}. DARI PROFIT KE LABA BERSIH</div>
      <div class="lp-net"><div class="lr-box g"><small>Total profit</small><b>${R$(all.lb)}</b><i>Dari tabel di atas</i></div><div class="lr-box r"><small>Pengeluaran operasional</small><b>(${R$(ops)})</b><i>${opsList.length} catatan di kas laci</i></div><div class="lr-box r"><small>Beban toko</small><b>(${R$(beban)})</b><i>Gaji, listrik, wifi, dll. (tarikan)</i></div><div class="lr-box ${bersih < 0 ? 'r' : 'g'}"><small>Laba bersih</small><b>${R$(bersih)}</b><i>Profit − pengeluaran − beban</i></div></div>
      <div class="lp-final ${bersih < 0 ? 'neg' : ''}"><span>LABA BERSIH PERIODE INI</span><b>${R$(bersih)}</b></div>
      <div class="lr-foot">Omset BRILink dihitung dari jasa admin (bukan nominal transfer). Profit service = bagian toko 50% setelah bagi hasil teknisi.<br>Dokumen dibuat otomatis oleh MU Komunika ERP · ${esc(App.user().nama)} · ${fmtTglJam(new Date().toISOString())}</div></div>`;
  };
  App.kirimProfit = (outlet, d1, d2) => App.kirimLaporan('Laporan Omset, Modal & Profit', () => App.laporanProfitHTML(outlet, d1, d2), `laporan-profit-${d1}_${d2}.png`, `Laporan Omset, Modal & Profit ${App.outletName(outlet)} — ${fmtTgl(d1 + 'T12:00:00')}${d1 !== d2 ? ' s/d ' + fmtTgl(d2 + 'T12:00:00') : ''}`);
  /* ---------- pratinjau + kirim ke WhatsApp ---------- */
  App.kirimLaporan = async (judul, buildHTML, filename, caption, noTujuan) => {
    const ld = App.modal(judul, '<p class="muted">⏳ Menyiapkan gambar laporan…</p>', { wide: true });
    let blob;
    let html;
    try { html = await buildHTML(); blob = await App.htmlToPNG(html); } catch (e) { console.error(e); ld.close(); return toast('Gagal membuat gambar laporan: ' + e.message, 'bad'); }
    ld.close();
    const url = URL.createObjectURL(blob);
    const file = new File([blob], filename, { type: 'image/png' });
    const canShare = !App.ARTIFACT && navigator.canShare && navigator.canShare({ files: [file] });
    App.modal(judul, `<div class="rpt-prev"><img src="${url}" alt="Pratinjau ${esc(judul)}"></div>
      <label class="f" style="margin-top:12px">Nomor WhatsApp tujuan (opsional)<input id="wl-no" inputmode="tel" placeholder="08xxxxxxxxxx — kosongkan untuk pilih kontak" value="${esc(noTujuan != null ? noTujuan : DB.settings.waLaporan || '')}"></label>
      <p class="small muted" style="margin:6px 0 0">${canShare ? 'Tekan <b>Kirim WhatsApp</b>, lalu pilih WhatsApp di menu bagikan.' : 'Di komputer: tekan <b>Kirim WhatsApp</b> — gambar disalin otomatis, lalu tempel (Ctrl+V) di chat WhatsApp yang terbuka. Bila gagal menyalin, gambar diunduh untuk dilampirkan.'}</p>`, {
      wide: true,
      foot: `<button class="btn" id="wl-pdf">${App.ic('printer', 15)} Cetak / PDF</button><button class="btn" id="wl-dl">${App.ic('download', 15)} Unduh gambar</button><button class="btn c-wa" id="wl-wa">${App.ic('whatsapp', 15)} Kirim WhatsApp</button>`,
      onMount: (m) => {
        $('#wl-dl', m).onclick = () => App.download(filename, blob);
        $('#wl-pdf', m).onclick = () => App.printHTML(`<div class="lr-print">${html}</div>`, '210mm', filename.replace(/.png$/, '.html'));
        $('#wl-wa', m).onclick = async () => {
          const no = waNo($('#wl-no', m).value);
          if (noTujuan == null && no !== (DB.settings.waLaporan ? waNo(DB.settings.waLaporan) : '')) { DB.settings.waLaporan = $('#wl-no', m).value.trim(); App.save(); }
          if (canShare) { try { await navigator.share({ files: [file], text: caption }); } catch (e) {} return; }
          let copied = false;
          try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); copied = true; } catch (e) {}
          if (!copied) await App.download(filename, blob);
          window.open(no ? `https://wa.me/${no}?text=${encodeURIComponent(caption)}` : `https://wa.me/?text=${encodeURIComponent(caption)}`, '_blank', 'noopener');
          toast(copied ? 'Gambar laporan disalin — tempel (Ctrl+V) di chat WhatsApp' : 'Gambar diunduh — lampirkan di chat WhatsApp', 'good');
        };
      },
    });
  };
  App.kirimHarian = (outlet, tgl) => App.kirimLaporan('Laporan Harian', () => App.laporanHarianHTML(outlet, tgl), `laporan-harian-${tgl}.png`, `Laporan Harian ${App.outletName(outlet)} — ${fmtTgl(tgl + 'T12:00:00')}`);
  App.kirimResmi = (outlet, d1, d2) => App.kirimLaporan('Laporan Dokumen Resmi', () => App.laporanResmiHTML(outlet, d1, d2), `laporan-resmi-${d1}_${d2}.png`, `Laporan ${App.outletName(outlet)} — ${fmtTgl(d1 + 'T12:00:00')}${d1 !== d2 ? ' s/d ' + fmtTgl(d2 + 'T12:00:00') : ''}`);
})();
