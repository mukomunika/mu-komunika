/* REKAP TRANSAKSI (PDF) — dari menu Riwayat Transaksi.
   Format: Laporan Dokumen Resmi (1. PPOB · 2.x barang per kategori · 3. Mini ATM / BRILink · 4. Service · ringkasan),
   langsung diunduh sebagai file  Rekap_Transaksi_YYYY-MM-DD.pdf  (rentang: Rekap_Transaksi_YYYY-MM-DD_sd_YYYY-MM-DD.pdf).
   Halaman A4 disusun sendiri (baris tabel tidak terpotong, judul kolom diulang tiap halaman), lalu tiap halaman
   digambar dengan html2canvas dan disatukan dengan jsPDF. Bila pustaka gagal dimuat → dialog cetak (Simpan sebagai PDF). */
'use strict';
(() => {
  const PW = 794, PH = 1123; /* A4 pada 96 dpi */
  const CDN = ['https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js', 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'];
  const loadJS = (src) => new Promise((res, rej) => { if ([...document.scripts].some((s) => s.src === src)) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Gagal memuat ' + src)); document.head.appendChild(s); });
  const libs = async () => { if (!window.html2canvas) await loadJS(CDN[0]); if (!(window.jspdf && window.jspdf.jsPDF)) await loadJS(CDN[1]); };

  const num = (v) => { const r = Math.round((v || 0) * 100) / 100; return Math.abs(r).toLocaleString('id-ID', { maximumFractionDigits: 2 }); };
  const R = (v) => (v < 0 ? '-Rp ' : 'Rp ') + num(v);
  const L$ = (v) => (v < 0 ? '-Rp ' : '+Rp ') + num(v);
  const mg = (lb, om) => (om ? ((lb / om) * 100).toFixed(1) : '0.0') + '%';
  const tglPanjang = (d) => { const x = new Date(d + 'T12:00:00'); return `${HARI[x.getDay()]}, ${pad(x.getDate())} ${BULAN[x.getMonth()]} ${x.getFullYear()}`; };
  const dicetak = () => { const x = new Date(); return `${pad(x.getDate())} ${BULAN[x.getMonth()]} ${x.getFullYear()} pukul ${pad(x.getHours())}.${pad(x.getMinutes())}`; };
  const VIAN = { cash: 'Tunai', lebihan: 'TF Lebihan', potong: 'Potong Dalam', split: 'Split' };
  App.namaRekap = (d1, d2) => `Rekap_Transaksi_${d1}${d2 && d2 !== d1 ? '_sd_' + d2 : ''}`;

  const CSS = `
  .rk{width:${PW}px;background:#fff;color:#111827;font-family:Arial,"Helvetica Neue",Helvetica,sans-serif;font-size:8.5px;line-height:1.3}
  .rk *{box-sizing:border-box}
  .rk-pg{width:${PW}px;height:${PH}px;padding:34px 40px;background:#fff;overflow:hidden;position:relative}
  .rk-h{display:flex;gap:14px;align-items:center;padding-bottom:9px;border-bottom:2px solid #111827}
  .rk-h img{width:52px;height:52px;object-fit:contain;border-radius:6px}
  .rk-h b{display:block;font-size:19px;font-weight:900;letter-spacing:.1px;color:#111827}
  .rk-h span{display:block;font-size:9.5px;font-weight:600;color:#4b5563;margin-top:2px}
  .rk-ti{text-align:center;margin:13px 0 14px}
  .rk-ti b{display:block;font-size:13px;font-weight:900;letter-spacing:.6px}
  .rk-ti span{display:block;font-size:8px;color:#6b7280;margin-top:3px}
  .rk-ti span i{font-style:normal;font-weight:700;color:#4b5563}
  .rk-tab{display:inline-block;color:#fff;font-weight:800;font-size:8.5px;padding:5px 8px;border-radius:5px 5px 0 0;margin-top:12px}
  .rk-tab.gold{background:#C9A063}.rk-tab.slate{background:#4A6178}.rk-tab.purple{background:#7E57A8}
  .rk-kh{display:flex;justify-content:space-between;align-items:center;background:#E2E8F0;border:1px solid #CBD5E1;border-bottom:0;border-radius:5px 5px 0 0;padding:6px 9px;font-weight:800;font-size:9px;margin-top:14px}
  .rk-kh span{font-weight:700;font-size:8.5px}
  table.rk-t{width:100%;border-collapse:collapse;border:1px solid #D1D5DB}
  .rk-t th{background:#EFEFEF;font-size:7.5px;font-weight:700;text-transform:uppercase;color:#333;text-align:left;padding:5px 5px;border-bottom:1.5px solid #D1D5DB;letter-spacing:.2px}
  .rk-t td{font-size:8.5px;padding:4px 5px;border-top:1px solid #E5E7EB;border-left:1px solid #E5E7EB;vertical-align:middle;font-weight:400}
  .rk-t td:first-child{border-left:0}
  .rk-t .n{text-align:right;white-space:nowrap}.rk-t .c{text-align:center}
  .rk-t td.n:not(.m){font-weight:700}
  .rk-t td.m{color:#666}
  .rk-t td.no{color:#666;text-align:center}
  .rk-t .lb{color:#15803D}
  .rk-t td.lb.neg{color:#B91C1C}
  .rk-t tr.tot td{background:#F1F5F9;border-top:2px solid #222;font-weight:700}
  .rk-t td.ket{font-size:8px}
  .rk-sum{display:flex;justify-content:space-between;align-items:center;gap:16px;margin-top:18px;border:1px solid #D1D5DB;border-radius:8px;background:#F8FAFC;padding:13px 18px}
  .rk-sum .l{flex:1;min-width:0}.rk-sum .l b{display:block;font-size:11.5px;font-weight:800;white-space:nowrap}
  .rk-sum .l span{display:block;font-size:8.5px;color:#6B7280;margin-top:3px}
  .rk-sum .r{text-align:right;white-space:nowrap;flex:none}
  .rk-sum .r .om{font-size:13px;font-weight:800}.rk-sum .r .om em{font-style:normal;color:#15803D}
  .rk-sum .r .md{font-size:9px;color:#4B5563;margin-top:2px}.rk-sum .r .md b{color:#374151}
  .rk-sum .r .lbt{font-size:12.5px;font-weight:800;color:#15803D;margin-top:2px}
  .rk-empty{text-align:center;color:#9CA3AF;padding:10px 0;font-size:8.5px;font-style:italic}
  .rk-foot{position:absolute;left:40px;right:40px;bottom:14px;display:flex;justify-content:space-between;font-size:7px;color:#9CA3AF}
  `;

  App.CSS_REKAP = CSS;

  /* ---------- isi dokumen (satu kolom panjang, nanti dipotong per halaman) ---------- */
  App.rekapHTML = async (list, outlet, d1, d2, filterTxt, opt = {}) => {
    const logo = await App.logoDataURL(outlet);
    const T = App.tokoInfo(outlet);
    const lap = App.can('laporan'); /* kasir: tanpa modal & laba */
    const trx = list.filter((t) => t.status !== 'batal');
    const lines = trx.flatMap((t) => App.lines(t).map((l) => ({ ...l, t }))).filter((l) => !opt.kats || !opt.kats.length || opt.kats.includes(l.kat));
    const nm = (l) => {
      let n = l.nama || l.t.produkNama || menuById(l.t.menu).nama;
      const srv = l.serverId || l.t.serverId; /* PPOB: tampilkan server di belakang nama, seperti "PULSA 5K (SAGARA)" */
      if (l.kat === 'sp' && srv && !/\(.+\)\s*$/.test(n)) n += ` (${App.kanalNama(srv)})`;
      return n;
    };
    const grp = (ls, key) => { const m = new Map(); ls.forEach((l) => { const k = key(l); if (!m.has(k)) m.set(k, []); m.get(k).push(l); }); return [...m.values()]; };
    const agg = (g) => { const q = sum(g, (l) => l.qty || 1), om = sum(g, (l) => l.omzet), lb = sum(g, (l) => l.laba); return { nama: nm(g[0]), q, om, lb, md: om - lb, ms: (om - lb) / (q || 1), hj: om / (q || 1) }; };
    let out = '';
    let omT = 0, lbT = 0;

    /* 1. PPOB */
    const pp = grp(lines.filter((l) => l.kat === 'sp'), (l) => nm(l).toUpperCase()).map(agg).sort((a, b) => b.om - a.om || b.q - a.q);
    if (pp.length) {
      const q = sum(pp, (r) => r.q), om = sum(pp, (r) => r.om), lb = sum(pp, (r) => r.lb);
      omT += om; lbT += lb;
      out += `<div class="rk-tab gold" data-kw>1. PPOB &amp; PRODUK DIGITAL (PULSA / DATA / TOKEN)</div>
        <table class="rk-t"><thead><tr><th>Nama produk digital</th><th class="c" style="width:90px">Qty</th>${lap ? '<th class="n">Modal satuan</th>' : ''}<th class="n">Total omset</th>${lap ? '<th class="n lb">Laba</th>' : ''}</tr></thead><tbody>
        ${pp.map((r) => `<tr><td>${esc(r.nama)}</td><td class="c">${num(r.q)}</td>${lap ? `<td class="n m">${R(r.ms)}</td>` : ''}<td class="n">${R(r.om)}</td>${lap ? `<td class="n lb ${r.lb < 0 ? 'neg' : ''}">${L$(r.lb)}</td>` : ''}</tr>`).join('')}
        <tr class="tot"><td>TOTAL PPOB</td><td class="c">${num(q)}</td>${lap ? `<td class="n">${R(om - lb)}</td>` : ''}<td class="n">${R(om)}</td>${lap ? `<td class="n lb">${L$(lb)}</td>` : ''}</tr></tbody></table>`;
    }

    /* 2. barang per kategori (urutan kategori seperti di Inventory) */
    const fis = lines.filter((l) => l.t.items && !['sp', 'admin', 'service'].includes(l.kat));
    const urut = App.katBarang().map((k) => k.id);
    const kats = [...new Set(fis.map((l) => l.kat))].sort((a, b) => (urut.indexOf(a) + 1 || 99) - (urut.indexOf(b) + 1 || 99));
    kats.forEach((k, i) => {
      const rows = grp(fis.filter((l) => l.kat === k), (l) => nm(l).toUpperCase()).map(agg).sort((a, b) => b.q - a.q || b.om - a.om);
      const q = sum(rows, (r) => r.q), om = sum(rows, (r) => r.om), lb = sum(rows, (r) => r.lb);
      omT += om; lbT += lb;
      const K = esc(k === 'acc' ? 'AKSESORIS' : katNama(k).toUpperCase());
      out += `<div class="rk-kh" data-kw>2.${i + 1}. KATEGORI: ${K}<span>${num(q)} Pcs Terjual${lap ? ' · Margin: ' + mg(lb, om) : ''}</span></div>
        <table class="rk-t"><thead><tr><th class="c" style="width:44px">No</th><th>Nama produk / barang</th><th class="c">Qty</th>${lap ? '<th class="n">Modal satuan</th><th class="n">Total modal</th>' : ''}<th class="n">Harga jual</th><th class="n">Total omset</th>${lap ? '<th class="n lb">Laba</th>' : ''}</tr></thead><tbody>
        ${rows.map((r, x) => `<tr><td class="no">${x + 1}</td><td>${esc(r.nama.toUpperCase())}</td><td class="c">${num(r.q)}</td>${lap ? `<td class="n m">${R(r.ms)}</td><td class="n m">${R(r.md)}</td>` : ''}<td class="n m">${R(r.hj)}</td><td class="n">${R(r.om)}</td>${lap ? `<td class="n lb ${r.lb < 0 ? 'neg' : ''}">${L$(r.lb)}</td>` : ''}</tr>`).join('')}
        <tr class="tot"><td colspan="2" class="n">SUBTOTAL ${K}:</td><td class="c">${num(q)}</td>${lap ? `<td class="n">-</td><td class="n">${R(om - lb)}</td>` : ''}<td class="n">-</td><td class="n">${R(om)}</td>${lap ? `<td class="n lb">${L$(lb)}</td>` : ''}</tr></tbody></table>`;
    });

    /* 3. Mini ATM / BRILink */
    const bolehKat = (k) => !opt.kats || !opt.kats.length || opt.kats.includes(k);
    const bk = trx.filter((t) => bolehKat('admin') && menuById(t.menu).kat === 'admin').sort((a, b) => a.waktu.localeCompare(b.waktu));
    if (bk.length) {
      const ket = (t) => {
        const kn = App.kanalNama(App.kanalAsetTrx(t) || t.kanalMasuk || t.kanalKeluar) || '-';
        const bank = t.adminVia === 'potong' || t.adminVia === 'lebihan' ? '[BANK] ' : '';
        const jenis = t.menu === 'transfer' ? 'Transfer' : t.menu === 'ewallet' ? 'Top Up E-Wallet' : t.menu === 'setor' ? 'Setor Tunai' : `${bank}${t.menu === 'gestun' ? 'Gesek Tunai' : 'Tarik Tunai'} [${VIAN[t.adminVia] || 'Tunai'}]`;
        const plg = t.pelangganId && DB.pelanggan.find((p) => p.id === t.pelangganId);
        const tuj = t.menu === 'transfer' || t.menu === 'ewallet' ? [t.tujuan && t.tujuan.penyedia, t.tujuan && t.tujuan.atasNama].filter(Boolean).join(' ') : '';
        return `${jenis} (${kn}) - Nom ${R(t.nominal)}${tuj ? ' ke ' + tuj : ''}${t.biayaBank ? ' | Adm Bank: ' + R(t.biayaBank) : ''} | Catatan: ${plg ? plg.nama : 'Pelanggan Umum'}${t.catatan ? ' · ' + t.catatan : ''}`;
      };
      const om = sum(bk, (t) => t.admin || 0), lb = sum(bk, (t) => t.laba || 0);
      omT += om; lbT += lb;
      const tf = bk.filter((t) => ['transfer', 'ewallet', 'setor'].includes(t.menu)).length, wd = bk.filter((t) => t.menu === 'tarik').length, edc = bk.filter((t) => t.menu === 'gestun').length;
      out += `<div class="rk-tab slate" data-kw>3. MINI ATM / TRANSAKSI BRILINK</div>
        <table class="rk-t"><thead><tr><th>Keterangan transaksi</th><th class="n" style="width:150px">Volume transaksi</th>${lap ? '<th class="n lb" style="width:120px">Fee / profit</th>' : ''}</tr></thead><tbody>
        ${bk.map((t) => `<tr><td class="ket">${esc(ket(t))}</td><td class="n">${R(t.admin || 0)}</td>${lap ? `<td class="n lb ${t.laba < 0 ? 'neg' : ''}">${R(t.laba || 0)}</td>` : ''}</tr>`).join('')}
        <tr class="tot"><td>TOTAL (TF: ${tf} | WD: ${wd} | EDC: ${edc})</td><td class="n">${R(om)}</td>${lap ? `<td class="n lb">${R(lb)}</td>` : ''}</tr></tbody></table>`;
    }

    /* 4. Service HP */
    const sv = trx.filter((t) => bolehKat('service') && t.menu === 'service');
    if (sv.length) {
      const om = sum(sv, (t) => t.total), lb = sum(sv, (t) => t.laba);
      omT += om; lbT += lb;
      out += `<div class="rk-tab purple" data-kw>4. SERVICE HP</div>
        <table class="rk-t"><thead><tr><th>Keterangan service</th><th class="n">Biaya service</th>${lap ? '<th class="n">Modal / sparepart</th><th class="n lb">Laba toko</th>' : ''}</tr></thead><tbody>
        ${sv.map((t) => { const s = t.service || {}; return `<tr><td class="ket">${esc([s.perangkat, s.keluhan || s.tindakan].filter(Boolean).join(' — ') || 'Service')} | ${esc((t.items || []).map((i) => i.nama).join(', ') || 'tanpa sparepart')} | Pelanggan: ${esc(s.nama || 'Umum')}</td><td class="n">${R(t.total)}</td>${lap ? `<td class="n m">${R(t.total - t.laba)}</td><td class="n lb">${L$(t.laba)}</td>` : ''}</tr>`; }).join('')}
        <tr class="tot"><td>TOTAL SERVICE (${sv.length} nota)</td><td class="n">${R(om)}</td>${lap ? `<td class="n">${R(om - lb)}</td><td class="n lb">${L$(lb)}</td>` : ''}</tr></tbody></table>`;
    }

    if (!out) out = '<div class="rk-empty">Tidak ada transaksi pada periode ini.</div>';
    if (opt.ekstra) out += opt.ekstra;
    const per = tglPanjang(d1) + (d2 && d2 !== d1 ? ' – ' + tglPanjang(d2) : '');
    return `<div class="rk"><style>${CSS}</style>
      <div class="rk-h"><img src="${logo}" alt=""><div><b>${esc(T.nama.toUpperCase())}</b>${T.alamat ? `<span>${esc(T.alamat)}</span>` : ''}${T.hp ? `<span>Telp/WhatsApp: ${esc(T.hp)}</span>` : ''}</div></div>
      <div class="rk-ti"><b>${esc(opt.judul || 'LAPORAN DOKUMEN RESMI')}</b><span>Dicetak: <i>${dicetak()}</i></span></div>
      ${out}
      <div class="rk-sum"><div class="l"><b>RINGKASAN TOTAL TRANSAKSI</b><span>Periode: ${per} · Filter: ${esc(filterTxt || 'Semua transaksi')}</span><span>${trx.length} transaksi${list.length - trx.length ? ` · ${list.length - trx.length} dibatalkan (tidak dihitung)` : ''}</span></div>
        <div class="r"><div class="om">TOTAL OMSET: <em>${R(omT)}</em></div>${lap ? `<div class="md">Total Modal: <b>${R(omT - lbT)}</b></div><div class="lbt">TOTAL LABA / MARGIN: ${L$(lbT)}</div>` : ''}</div></div>${opt.penutup || ''}</div>`;
  };

  /* ---------- susun halaman A4: baris tabel tidak terpotong, judul kolom diulang ---------- */
  function susunHalaman(src, host, footTxt) {
    const pages = [];
    let pg, body;
    const H = PH - 38 - 40; /* tinggi isi (padding atas 38, bawah 40 untuk footer) */
    const baru = () => { pg = document.createElement('div'); pg.className = 'rk-pg'; body = document.createElement('div'); pg.appendChild(body); host.appendChild(pg); pages.push(pg); };
    const penuh = () => body.offsetHeight > H;
    baru();
    const style = src.querySelector('style');
    [...src.children].forEach((el) => {
      if (el === style) return;
      if (el.tagName === 'TABLE') {
        const head = el.tHead, rows = [...el.tBodies[0].rows];
        let tb = null;
        const mulai = () => { const t = el.cloneNode(false); t.appendChild(head.cloneNode(true)); tb = document.createElement('tbody'); t.appendChild(tb); body.appendChild(t); return t; };
        let t = mulai();
        rows.forEach((r) => {
          const c = r.cloneNode(true);
          tb.appendChild(c);
          if (!penuh()) return;
          tb.removeChild(c);
          /* tabel belum berisi baris di halaman ini → pindahkan bersama judul bagiannya */
          const ikut = [];
          if (!tb.rows.length) { body.removeChild(t); const prev = body.lastElementChild; if (prev && prev.hasAttribute('data-kw')) { body.removeChild(prev); ikut.push(prev); } }
          baru(); ikut.forEach((x) => body.appendChild(x));
          t = mulai(); tb.appendChild(c);
        });
        return;
      }
      const c = el.cloneNode(true);
      body.appendChild(c);
      if (penuh() && body.children.length > 1) { body.removeChild(c); baru(); body.appendChild(c); }
    });
    pages.forEach((p, i) => { const f = document.createElement('div'); f.className = 'rk-foot'; f.innerHTML = `<span>${esc(footTxt)}</span><span>Halaman ${i + 1} dari ${pages.length}</span>`; p.appendChild(f); });
    return pages;
  }

  /* ---------- LAPORAN PENJUALAN (format laporan lama: ringkasan, grafik, rincian per kategori) ----------
     isi memakai kelas tampilan aplikasi (styles.css); kotak .kat-sec / .tbl-wrap boleh terpotong antar halaman,
     tabel dipotong per baris dengan judul kolom diulang, judul bagian ikut pindah bersama baris pertamanya. */
  App.CSS_LAP = `
  .rkL{--surface:#fff;--surface2:#F3F4F6;--border:#D1D5DB;--text:#111827;--muted:#6B7280;color:#111827;font-size:11px;line-height:1.35}
  .rk.rkL{width:${PW}px;background:#fff;font-family:var(--font-h, "Segoe UI", system-ui, sans-serif)}
  .rkL *{box-sizing:border-box}
  .rkL .rk-pg{width:${PW}px;height:${PH}px;padding:34px 36px;background:#fff;overflow:hidden;position:relative}
  .rkL .rk-foot{position:absolute;left:36px;right:36px;bottom:14px;display:flex;justify-content:space-between;font-size:8px;color:#9CA3AF}
  .rkL h3{font-size:13px;margin:12px 0 6px}
  .rkL .rkL-h{display:flex;gap:12px;align-items:center;padding-bottom:9px;border-bottom:2px solid #111827;margin-bottom:8px}
  .rkL .rkL-h img{width:52px;height:52px;object-fit:contain;border-radius:6px}
  .rkL .rkL-h b{display:block;font-size:14px;font-weight:900}
  .rkL .rkL-h span{display:block;font-size:10px;color:#4B5563;margin-top:2px}
  .rkL .rkL-s{font-size:11px;margin:6px 0 4px}
  .rkL .tbl-wrap{max-height:none!important;overflow:visible!important;box-shadow:none;border-radius:6px}
  .rkL table.t th{position:static;padding:5px 6px;font-size:8.5px;letter-spacing:.03em;background:#F3F4F6}
  .rkL table.t td{padding:4px 6px;font-size:9.5px}
  .rkL table.t tr:hover td{background:transparent}
  .rkL table.t td:first-child,.rkL table.t td.num,.rkL table.t th.num{white-space:nowrap}
  .rkL .kat-sec{margin-top:10px;padding:8px 10px;border-radius:8px}
  .rkL .kat-sec-h{margin-bottom:6px}
  .rkL .stat{padding:8px 10px}.rkL .stat .val{font-size:14px}
  .rkL .rkL-f{font-size:9px;color:#6B7280;margin-top:12px}
  .rkL *{-webkit-print-color-adjust:exact;print-color-adjust:exact}`;

  function susunDok(src, host, footTxt) {
    const pages = [];
    const H = PH - 38 - 40;
    let chain; /* chain[0] = isi halaman, chain[i] = salinan wadah ke-i */
    const buka = (path) => {
      const pg = document.createElement('div'); pg.className = 'rk-pg';
      const body = document.createElement('div'); pg.appendChild(body); host.appendChild(pg); pages.push(pg);
      chain = [body]; path.forEach((a) => { const c = a.cloneNode(false); chain[chain.length - 1].appendChild(c); chain.push(c); });
    };
    const penuh = () => chain[0].offsetHeight > H;
    const pecah = (el) => el.matches('.kat-sec,.tbl-wrap');
    const judul = (el) => /^H[1-6]$/.test(el.tagName) || el.matches('.kat-sec-h,[data-kw]');
    const cur = () => chain[chain.length - 1];
    /* pindah ke halaman baru; bila tabel belum berisi baris, judul-judul di atasnya ikut pindah */
    const pindah = (path, kosong) => {
      const bawa = [];
      if (kosong) {
        let d = chain.length - 1;
        for (;;) {
          const x = chain[d];
          while (x.lastElementChild && judul(x.lastElementChild)) { const j = x.lastElementChild; x.removeChild(j); bawa.unshift({ d, j }); }
          if (d === 0 || x.children.length) break;
          x.remove(); d--;
        }
      }
      buka(path);
      bawa.forEach(({ d, j }) => (chain[d] || cur()).insertBefore(j, chain[d + 1] && chain[d + 1].parentNode === chain[d] ? chain[d + 1] : null));
    };
    const tabel = (el, path) => {
      const head = el.tHead, foot = el.tFoot, rows = [...el.tBodies].flatMap((b) => [...b.rows]);
      let t, tb;
      /* lebar kolom diukur dari tabel utuh lalu dikunci, agar potongan di tiap halaman sama lebar & tinggi baris tidak berubah */
      const utuh = el.cloneNode(true); cur().appendChild(utuh);
      const ws = head && head.rows[0] ? [...utuh.tHead.rows[0].cells].map((c) => c.getBoundingClientRect().width) : [];
      utuh.remove();
      const mulai = () => {
        t = el.cloneNode(false);
        if (head) { const h = head.cloneNode(true); if (ws.length) { t.style.tableLayout = 'fixed'; [...h.rows[0].cells].forEach((c, i) => (c.style.width = ws[i] + 'px')); } t.appendChild(h); }
        tb = document.createElement('tbody'); t.appendChild(tb); cur().appendChild(t);
      };
      mulai();
      const ganti = () => { const kosong = !tb.rows.length; if (kosong) t.remove(); pindah(path, kosong); mulai(); };
      rows.forEach((r) => {
        const c = r.cloneNode(true); tb.appendChild(c);
        if (!penuh()) return;
        tb.removeChild(c);
        if (!tb.rows.length && chain[0].children.length <= 1 && chain[0].firstElementChild && chain[0].firstElementChild.contains(t)) { tb.appendChild(c); return; } /* baris lebih tinggi dari halaman */
        ganti(); tb.appendChild(c);
      });
      if (foot) {
        const f = foot.cloneNode(true); t.appendChild(f);
        if (penuh() && tb.rows.length > 1) { const sisa = []; while (penuh() && tb.rows.length > 1) { const last = tb.lastElementChild; last.remove(); sisa.unshift(last); } f.remove(); ganti(); sisa.forEach((x) => tb.appendChild(x)); t.appendChild(f); }
      }
    };
    const taruh = (el, path) => {
      if (el.tagName === 'STYLE') return;
      if (el.tagName === 'TABLE') return tabel(el, path);
      if (pecah(el)) {
        const c = el.cloneNode(false); cur().appendChild(c); chain.push(c);
        [...el.children].forEach((ch) => taruh(ch, [...path, el]));
        chain.pop();
        return;
      }
      const c = el.cloneNode(true); cur().appendChild(c);
      if (penuh() && chain[0].children.length > 1) {
        c.remove();
        /* judul tepat di atasnya ikut pindah */
        const bawa = []; while (cur().lastElementChild && judul(cur().lastElementChild)) { bawa.unshift(cur().lastElementChild); cur().lastElementChild.remove(); }
        buka(path); bawa.forEach((b) => cur().appendChild(b)); cur().appendChild(c);
      }
    };
    buka([]);
    [...src.children].forEach((el) => taruh(el, []));
    pages.forEach((p, i) => { const f = document.createElement('div'); f.className = 'rk-foot'; f.innerHTML = `<span>${esc(footTxt)}</span><span>Halaman ${i + 1} dari ${pages.length}</span>`; p.appendChild(f); });
    return pages;
  }

  /* ---------- susun halaman di luar layar (dipakai pratinjau, PDF & cetak) ---------- */
  async function buatHalaman(html, outlet, nama) {
    const host = document.createElement('div');
    host.style.cssText = `position:fixed;left:-${PW + 4000}px;top:0;width:${PW}px;pointer-events:none;z-index:-1`;
    host.innerHTML = html;
    document.body.appendChild(host);
    const src = host.firstElementChild;
    await Promise.all([...src.querySelectorAll('img')].map((im) => (im.complete ? 1 : new Promise((r) => { im.onload = im.onerror = r; }))));
    /* tunggu huruf (mis. angka JetBrains Mono) selesai dimuat agar tinggi baris yang diukur sama dengan hasil akhir */
    void host.offsetHeight; if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (e) {} }
    const wrap = document.createElement('div'); wrap.className = src.className || 'rk'; src.querySelectorAll(':scope > style').forEach((st) => wrap.appendChild(st.cloneNode(true)));
    host.appendChild(wrap);
    const pages = (src.classList.contains('rkL') ? susunDok : susunHalaman)(src, wrap, `${App.tokoInfo(outlet).nama} · ${nama}`);
    src.remove();
    return { host, wrap, pages };
  }
  /* html2canvas belum mengenal warna color(srgb …) hasil color-mix() di styles.css → ubah ke rgba() pada salinan */
  const PROP_W = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'outline-color', 'text-decoration-color', 'fill', 'stroke'];
  const keRGB = (v) => v.replace(/color\(srgb\s+([\d.e+-]+)\s+([\d.e+-]+)\s+([\d.e+-]+)(?:\s*\/\s*([\d.e+-]+%?))?\)/g, (m, r, g, b, a) => {
    const al = a == null ? 1 : a.endsWith('%') ? parseFloat(a) / 100 : +a;
    return `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${al})`;
  });
  function warnaAman(doc) {
    const win = doc.defaultView;
    doc.querySelectorAll('.rk-pg, .rk-pg *').forEach((el) => {
      const cs = win.getComputedStyle(el);
      PROP_W.forEach((p) => { const v = cs.getPropertyValue(p); if (v && v.includes('color(')) el.style.setProperty(p, keRGB(v), 'important'); });
      ['background-image', 'box-shadow'].forEach((p) => { const v = cs.getPropertyValue(p); if (v && v.includes('color(')) el.style.setProperty(p, p === 'box-shadow' ? 'none' : keRGB(v), 'important'); });
    });
  }
  async function simpanPDF(pages, nama) {
    await libs();
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
    pdf.setProperties({ title: nama, creator: 'MU Komunika ERP' });
    for (let i = 0; i < pages.length; i++) {
      const tajam = pages[i].closest('.sk'); /* laporan stok: gambar lebih tajam */
      const cv = await window.html2canvas(pages[i], { scale: tajam ? 2.6 : 2, backgroundColor: '#ffffff', useCORS: true, logging: false, width: PW, height: PH, windowWidth: PW, onclone: warnaAman });
      if (i) pdf.addPage();
      pdf.addImage(cv.toDataURL('image/jpeg', tajam ? 0.86 : 0.7), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
    }
    await App.download(nama + '.pdf', pdf.output('blob'), 'application/pdf');
    toast(`${nama}.pdf tersimpan (${pages.length} halaman)`, 'good');
  }
  /* cetak lewat iframe: 1 halaman susunan = 1 lembar A4; nama file "Simpan sebagai PDF" = judul dokumen */
  function cetak(wrap, nama) {
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(f);
    const d = f.contentDocument;
    d.open();
    d.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(nama)}</title><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"><link rel="stylesheet" href="${location.href.replace(/[#?].*$/, '').replace(/[^/]*$/, '')}styles.css?v=${window.MU_VER || ''}"><style>@page{size:A4;margin:0}html,body{margin:0;padding:0;background:#fff}.rk-pg{page-break-after:always;break-after:page;width:210mm!important;height:297mm!important}.rk-pg:last-child{page-break-after:auto;break-after:auto}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${wrap.outerHTML}</body></html>`);
    d.close();
    const judulLama = document.title;
    document.title = nama;
    setTimeout(() => {
      try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { toast('Gagal membuka jendela cetak', 'bad'); }
      setTimeout(() => { document.title = judulLama; f.remove(); }, 1500);
    }, 900);
  }

  /* ---------- tombol di Riwayat Transaksi: PRATINJAU dulu, lalu Cetak / Simpan PDF ---------- */
  App.unduhRekapPDF = (list, outlet, d1, d2, filterTxt) =>
    App.pratinjauRekap(() => App.rekapHTML(list, outlet, d1, d2, filterTxt), outlet, d1, d2, App.namaRekap(d1, d2), 'Rekap Transaksi');

  /* pratinjau umum (Riwayat Transaksi & Laporan Penjualan): lihat rekap dulu → Simpan PDF / Cetak */
  App.pratinjauRekap = async (buatHTML, outlet, d1, d2, nama, judulDasar) => {
    const ld = App.modal(judulDasar, '<p class="muted">⏳ Menyusun laporan…</p>');
    let H;
    try { const html = await buatHTML(); H = await buatHalaman(html, outlet, nama); }
    catch (e) { ld.close(); console.error(e); return toast('Gagal menyusun rekap: ' + e.message, 'bad'); }
    ld.close();
    const per = (d) => { const x = new Date(d + 'T12:00:00'); return `${HARI[x.getDay()]}, ${pad(x.getDate())} ${BULAN[x.getMonth()]} ${x.getFullYear()}`; };
    const judul = `${judulDasar} (${per(d1)}${d2 && d2 !== d1 ? ' – ' + per(d2) : ''})`;
    const ov = document.createElement('div');
    ov.className = 'rkv';
    ov.innerHTML = `<style>
      .rkv{position:fixed;inset:0;z-index:9000;background:rgba(15,23,42,.55);display:flex;align-items:stretch;justify-content:center;padding:18px}
      .rkv-box{background:#fff;border-radius:14px;display:flex;flex-direction:column;width:100%;max-width:1500px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.35)}
      .rkv-top{display:flex;align-items:center;gap:12px;padding:12px 16px;background:#E8EFE6;border-bottom:1px solid #d6dfd3;flex-wrap:wrap}
      .rkv-ic{width:38px;height:38px;border-radius:9px;background:#dfe6f3;color:#4F46E5;font-weight:800;font-size:12px;display:grid;place-items:center;flex:none}
      .rkv-t{flex:1;min-width:180px}.rkv-t b{display:block;font-size:15px;color:#111827}.rkv-t span{font-size:11px;color:#4b5563}
      .rkv-top button{border:0;border-radius:9px;padding:9px 14px;font-weight:700;font-size:13px;cursor:pointer;display:inline-flex;gap:6px;align-items:center}
      .rkv-p{background:#4F46E5;color:#fff}.rkv-s{background:#15803D;color:#fff}.rkv-x{background:#FDE2E4;color:#BE123C}
      .rkv-top button:disabled{opacity:.6;cursor:wait}
      .rkv-scroll{flex:1;overflow:auto;background:#fff;padding:16px 0}
      .rkv-pages{margin:0 auto;width:${PW}px;transform-origin:top left}
      .rkv-pages .rk-pg{margin:0 auto 14px;box-shadow:0 0 0 1px #e5e7eb,0 4px 14px rgba(0,0,0,.08)}
      @media (max-width:700px){.rkv{padding:0}.rkv-box{border-radius:0}}
    </style>
    <div class="rkv-box"><div class="rkv-top"><div class="rkv-ic">PDF</div><div class="rkv-t"><b>${esc(judul)}</b><span>${esc(nama)}.pdf · ${H.pages.length} halaman</span></div>
      <button class="rkv-p" data-a="print">🖨️ Cetak</button><button class="rkv-s" data-a="pdf">💾 Simpan PDF</button><button class="rkv-x" data-a="close">✕ Tutup</button></div>
      <div class="rkv-scroll"><div class="rkv-pages"></div></div></div>`;
    document.body.appendChild(ov);
    const box = ov.querySelector('.rkv-pages');
    const tampil = H.wrap.cloneNode(true);
    box.appendChild(tampil);
    /* layar sempit (HP): perkecil halaman agar pas lebar layar */
    const pas = () => { const w = ov.querySelector('.rkv-scroll').clientWidth - 16; const s = Math.min(1, w / PW); box.style.transform = s < 1 ? `scale(${s})` : ''; box.style.marginLeft = s < 1 ? '8px' : ''; box.style.height = s < 1 ? tampil.offsetHeight * s + 'px' : ''; };
    pas(); window.addEventListener('resize', pas);
    const tutup = () => { window.removeEventListener('resize', pas); document.removeEventListener('keydown', esc_); ov.remove(); H.host.remove(); };
    const esc_ = (e) => { if (e.key === 'Escape') tutup(); };
    document.addEventListener('keydown', esc_);
    ov.querySelector('[data-a=close]').onclick = tutup;
    ov.querySelector('[data-a=print]').onclick = () => cetak(H.wrap, nama);
    ov.querySelector('[data-a=pdf]').onclick = async (e) => {
      const b = e.currentTarget; b.disabled = true; const t = b.innerHTML; b.innerHTML = '⏳ Menyimpan…';
      try { await simpanPDF(H.pages, nama); }
      catch (err) { console.warn(err); toast('Gagal membuat PDF langsung — pakai Cetak lalu pilih "Simpan sebagai PDF"', 'bad'); }
      b.disabled = false; b.innerHTML = t;
    };
  };
})();
