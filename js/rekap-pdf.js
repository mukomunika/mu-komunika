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
  .rk{width:${PW}px;background:#fff;color:#111827;font-family:Arial,"Helvetica Neue",Helvetica,sans-serif;font-size:11px;line-height:1.3}
  .rk *{box-sizing:border-box}
  .rk-pg{width:${PW}px;height:${PH}px;padding:38px 46px;background:#fff;overflow:hidden;position:relative}
  .rk-h{display:flex;gap:22px;align-items:center;padding-bottom:14px;border-bottom:3px solid #111827}
  .rk-h img{width:84px;height:84px;object-fit:contain;border-radius:8px}
  .rk-h b{display:block;font-size:27px;font-weight:900;letter-spacing:.2px;color:#111827}
  .rk-h span{display:block;font-size:14px;font-weight:700;color:#4b5563;margin-top:4px}
  .rk-ti{text-align:center;margin:20px 0 22px}
  .rk-ti b{display:block;font-size:18px;font-weight:900;letter-spacing:1.2px}
  .rk-ti span{display:block;font-size:11px;color:#6b7280;margin-top:6px}
  .rk-ti span i{font-style:normal;font-weight:700;color:#4b5563}
  .rk-tab{display:inline-block;color:#fff;font-weight:800;font-size:12.5px;padding:7px 13px;border-radius:7px 7px 0 0;margin-top:14px}
  .rk-tab.gold{background:#C9A063}.rk-tab.slate{background:#4A6178}.rk-tab.purple{background:#7E57A8}
  .rk-kh{display:flex;justify-content:space-between;align-items:center;background:#E2E8F0;border:1px solid #CBD5E1;border-bottom:0;border-radius:7px 7px 0 0;padding:9px 14px;font-weight:800;font-size:12.5px;margin-top:22px}
  .rk-kh span{font-weight:700;font-size:12px}
  table.rk-t{width:100%;border-collapse:collapse;border:1px solid #D1D5DB}
  .rk-t th{background:#EFEFEF;font-size:10.5px;font-weight:800;text-transform:uppercase;color:#333;text-align:left;padding:9px 8px;border-bottom:2px solid #D1D5DB}
  .rk-t td{font-size:11px;padding:8px 8px;border-top:1px solid #E5E7EB;border-left:1px solid #E5E7EB;vertical-align:middle;font-weight:700}
  .rk-t td:first-child{border-left:0}
  .rk-t .n{text-align:right;white-space:nowrap}.rk-t .c{text-align:center}
  .rk-t td.m{color:#555;font-weight:400}
  .rk-t td.no{color:#555;font-weight:400;text-align:center}
  .rk-t .lb{color:#15803D}
  .rk-t td.lb.neg{color:#B91C1C}
  .rk-t tr:nth-child(even) td{background:#FAFBFC}
  .rk-t tr.tot td{background:#F1F5F9;border-top:2.5px solid #222;font-weight:800}
  .rk-t td.ket{font-size:10.5px}
  .rk-sum{display:flex;justify-content:space-between;align-items:center;gap:20px;margin-top:28px;border:1.5px solid #D1D5DB;border-radius:12px;background:#F8FAFC;padding:22px 30px}
  .rk-sum .l{flex:1;min-width:0}.rk-sum .l b{display:block;font-size:16px;font-weight:800;white-space:nowrap}
  .rk-sum .l span{display:block;font-size:12px;color:#6B7280;margin-top:6px}
  .rk-sum .r{text-align:right;white-space:nowrap;flex:none}
  .rk-sum .r .om{font-size:19px;font-weight:800}.rk-sum .r .om em{font-style:normal;color:#15803D}
  .rk-sum .r .md{font-size:13px;color:#4B5563;margin-top:3px}.rk-sum .r .md b{color:#374151}
  .rk-sum .r .lbt{font-size:18px;font-weight:800;color:#15803D;margin-top:4px}
  .rk-empty{text-align:center;color:#9CA3AF;padding:30px 0;font-size:13px}
  .rk-foot{position:absolute;left:46px;right:46px;bottom:16px;display:flex;justify-content:space-between;font-size:9px;color:#9CA3AF}
  `;

  /* ---------- isi dokumen (satu kolom panjang, nanti dipotong per halaman) ---------- */
  App.rekapHTML = async (list, outlet, d1, d2, filterTxt) => {
    const logo = await App.logoDataURL(outlet);
    const T = App.tokoInfo(outlet);
    const lap = App.can('laporan'); /* kasir: tanpa modal & laba */
    const trx = list.filter((t) => t.status !== 'batal');
    const lines = trx.flatMap((t) => App.lines(t).map((l) => ({ ...l, t })));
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
    const bk = trx.filter((t) => menuById(t.menu).kat === 'admin').sort((a, b) => a.waktu.localeCompare(b.waktu));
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
    const sv = trx.filter((t) => t.menu === 'service');
    if (sv.length) {
      const om = sum(sv, (t) => t.total), lb = sum(sv, (t) => t.laba);
      omT += om; lbT += lb;
      out += `<div class="rk-tab purple" data-kw>4. SERVICE HP</div>
        <table class="rk-t"><thead><tr><th>Keterangan service</th><th class="n">Biaya service</th>${lap ? '<th class="n">Modal / sparepart</th><th class="n lb">Laba toko</th>' : ''}</tr></thead><tbody>
        ${sv.map((t) => { const s = t.service || {}; return `<tr><td class="ket">${esc([s.perangkat, s.keluhan || s.tindakan].filter(Boolean).join(' — ') || 'Service')} | ${esc((t.items || []).map((i) => i.nama).join(', ') || 'tanpa sparepart')} | Pelanggan: ${esc(s.nama || 'Umum')}</td><td class="n">${R(t.total)}</td>${lap ? `<td class="n m">${R(t.total - t.laba)}</td><td class="n lb">${L$(t.laba)}</td>` : ''}</tr>`; }).join('')}
        <tr class="tot"><td>TOTAL SERVICE (${sv.length} nota)</td><td class="n">${R(om)}</td>${lap ? `<td class="n">${R(om - lb)}</td><td class="n lb">${L$(lb)}</td>` : ''}</tr></tbody></table>`;
    }

    if (!out) out = '<div class="rk-empty">Tidak ada transaksi pada periode ini.</div>';
    const per = tglPanjang(d1) + (d2 && d2 !== d1 ? ' – ' + tglPanjang(d2) : '');
    return `<div class="rk"><style>${CSS}</style>
      <div class="rk-h"><img src="${logo}" alt=""><div><b>${esc(T.nama.toUpperCase())}</b>${T.alamat ? `<span>${esc(T.alamat)}</span>` : ''}${T.hp ? `<span>Telp/WhatsApp: ${esc(T.hp)}</span>` : ''}</div></div>
      <div class="rk-ti"><b>LAPORAN DOKUMEN RESMI</b><span>Dicetak: <i>${dicetak()}</i></span></div>
      ${out}
      <div class="rk-sum"><div class="l"><b>RINGKASAN TOTAL TRANSAKSI</b><span>Periode: ${per} · Filter: ${esc(filterTxt || 'Semua transaksi')}</span><span>${trx.length} transaksi${list.length - trx.length ? ` · ${list.length - trx.length} dibatalkan (tidak dihitung)` : ''}</span></div>
        <div class="r"><div class="om">TOTAL OMSET: <em>${R(omT)}</em></div>${lap ? `<div class="md">Total Modal: <b>${R(omT - lbT)}</b></div><div class="lbt">TOTAL LABA / MARGIN: ${L$(lbT)}</div>` : ''}</div></div></div>`;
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

  /* ---------- tombol: unduh PDF ---------- */
  App.unduhRekapPDF = async (list, outlet, d1, d2, filterTxt) => {
    const nama = App.namaRekap(d1, d2);
    const ld = App.modal('Rekap Transaksi', `<p class="muted">⏳ Menyusun <b>${esc(nama)}.pdf</b>…</p>`);
    let html;
    try { html = await App.rekapHTML(list, outlet, d1, d2, filterTxt); } catch (e) { ld.close(); console.error(e); return toast('Gagal menyusun rekap: ' + e.message, 'bad'); }
    try {
      await libs();
      const host = document.createElement('div');
      host.style.cssText = `position:fixed;left:-${PW + 4000}px;top:0;width:${PW}px;pointer-events:none;z-index:-1`;
      host.innerHTML = html;
      document.body.appendChild(host);
      const src = host.firstElementChild;
      await Promise.all([...src.querySelectorAll('img')].map((im) => (im.complete ? 1 : new Promise((r) => { im.onload = im.onerror = r; }))));
      const wrap = document.createElement('div'); wrap.className = 'rk'; wrap.appendChild(src.querySelector('style').cloneNode(true));
      host.appendChild(wrap);
      const pages = susunHalaman(src, wrap, `${App.tokoInfo(outlet).nama} · ${nama}`);
      src.remove();
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
      pdf.setProperties({ title: nama, creator: 'MU Komunika ERP' });
      for (let i = 0; i < pages.length; i++) {
        const cv = await window.html2canvas(pages[i], { scale: 1.6, backgroundColor: '#ffffff', useCORS: true, logging: false, width: PW, height: PH, windowWidth: PW });
        if (i) pdf.addPage();
        pdf.addImage(cv.toDataURL('image/jpeg', 0.78), 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
      }
      host.remove();
      const blob = pdf.output('blob');
      ld.close();
      await App.download(nama + '.pdf', blob, 'application/pdf');
      toast(`${nama}.pdf diunduh (${pages.length} halaman)`, 'good');
    } catch (e) {
      console.warn('PDF langsung gagal, pakai dialog cetak', e);
      ld.close();
      /* cadangan: dialog cetak → "Simpan sebagai PDF" (nama file mengikuti judul halaman) */
      const judulLama = document.title;
      document.title = nama;
      const balik = () => { document.title = judulLama; window.removeEventListener('afterprint', balik); };
      window.addEventListener('afterprint', balik);
      App.printHTML(`<div class="lr-print">${html}</div>`, '210mm', nama + '.html');
      toast('Pilih "Simpan sebagai PDF" di jendela cetak', 'good');
    }
  };
})();
