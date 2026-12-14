/* LAPORAN STOK & KATALOG PRODUK (PDF) — tombol "Cetak PDF stok" di menu Produk & Stok.
   Barang dikelompokkan per kategori. Halaman, pratinjau, cetak & simpan PDF memakai mesin rekap-pdf.js. */
'use strict';
(() => {
  const R = (v) => 'Rp ' + fmtNum(Math.round(v || 0));
  const namaKat = (k) => (k === 'acc' ? 'AKSESORIS' : katNama(k).toUpperCase());
  /* warna kategori: kepala dibuat cukup tua agar tulisan putih terbaca; judul kolom & baris memakai warna yang sama tapi muda */
  const rgb = (h) => { const x = h.replace('#', ''); return (x.length === 3 ? [...x].map((c) => c + c) : x.match(/../g)).map((c) => parseInt(c, 16)); };
  const campur = (a, b, t) => a.map((v, i) => Math.round(v * t + b[i] * (1 - t)));
  const css = (a) => `rgb(${a.join(',')})`;
  const terang = (a) => { const l = a.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
  const PUTIH = [255, 255, 255];
  const palet = (hex) => {
    let k = rgb(hex); while (1.05 / (terang(k) + 0.05) < 5) k = campur(k, [0, 0, 0], 0.94);
    return { kepala: css(k), judul: css(campur(k, PUTIH, 0.24)), tulisan: css(campur(k, [0, 0, 0], 0.72)), genap: css(campur(k, PUTIH, 0.13)), ganjil: css(campur(k, PUTIH, 0.045)), garis: css(campur(k, PUTIH, 0.3)) };
  };
  const CSS = `
  .rk.sk{font-family:"Plus Jakarta Sans","Segoe UI",Arial,sans-serif;font-size:9px;line-height:1.35;word-spacing:1.6px}
  .rk.sk .rk-h{border-bottom:0;background:#13233F;border-radius:12px;padding:15px 20px;gap:16px}
  .rk.sk .rk-h img{width:56px;height:56px;background:#fff;border-radius:10px;padding:3px}
  .rk.sk .rk-h b{color:#fff;font-size:19px;font-weight:800;letter-spacing:0}.rk.sk .rk-h span{color:#CFD9EA;font-weight:500;font-size:9.5px}
  .sk-hr{margin-left:auto;text-align:right}.sk-hr i{display:block;font-style:normal;font-size:8.5px;color:#CFD9EA;margin-top:3px}
  .rk.sk .rk-h .sk-hr b{font-size:12px;font-weight:700}
  .sk-kt{display:flex;gap:9px;margin-top:11px}
  .sk-kt div{flex:1;border:1px solid #DCE3EC;border-radius:10px;background:#F8FAFC;padding:10px 11px}
  .sk-kt span{display:block;font-size:8.5px;color:#56657A;font-weight:500}
  .sk-kt b{display:block;font-size:13.5px;font-weight:700;color:#13233F;margin-top:3px;white-space:nowrap}
  .sk-kh{display:flex;justify-content:space-between;align-items:center;margin-top:15px;padding:9px 13px;border-radius:9px 9px 0 0;color:#fff;font-size:11px;font-weight:700;letter-spacing:.2px}
  .sk-kh span{font-size:9px;font-weight:600;letter-spacing:0}
  .rk.sk table.rk-t{table-layout:fixed}
  .rk.sk .rk-t th{text-transform:none;letter-spacing:0;font-size:9px;font-weight:700;padding:7px 8px;border-bottom:0}
  .rk.sk .rk-t th.n{text-align:right}.rk.sk .rk-t th.c{text-align:center}
  .rk.sk .rk-t td{padding:6px 8px;border-left:0;border-top:0;font-size:9.5px;font-weight:500;color:#1B2536}
  .rk.sk .rk-t td.no{color:#4A5568}
  .rk.sk .rk-t td.nm{font-weight:600;overflow-wrap:anywhere}
  .rk.sk .rk-t td.bc{font-size:8.5px;color:#4A5568;overflow-wrap:anywhere}
  .rk.sk .rk-t td.m{color:#3D4A5E}.rk.sk .rk-t td.n:not(.m){font-weight:700}
  .rk.sk .rk-t td.st{text-align:center;font-weight:700;font-size:10.5px}
  .rk.sk .rk-t td.stt{text-align:center;font-size:8.5px;font-weight:700;color:#13692F}
  .rk.sk .rk-t td.habis{color:#B01212}.rk.sk .rk-t td.restock{color:#94400A}
  .sk-end{display:flex;justify-content:space-between;align-items:flex-start;margin-top:18px}
  .sk-nt{font-size:9px;color:#475569;line-height:1.7}
  .sk-tt{width:180px;text-align:center;font-size:9.5px;color:#334155}.sk-tt b{display:block;margin-top:46px;border-top:1px solid #334155;padding-top:4px;font-weight:700}`;
  const STT = { habis: 'Habis', restock: 'Menipis', aman: 'Aman' };

  App.stokHTML = async (o, { kats = [], status = '', modal = false } = {}) => {
    const logo = await App.logoDataURL(o), T = App.tokoInfo(o);
    const all = DB.barang.filter((b) => App.diOutlet(b, o) && (!kats.length || kats.includes(b.kat)))
      .map((b) => { const h = App.hargaAktif(b, o); return { b, st: (b.stok || {})[o] || 0, s: App.stokStatus(b, o), modal: h.modal, jual: h.jual }; })
      .filter((x) => !status || (status === 'ada' ? x.st > 0 : x.s === status));
    const urut = App.katBarang().map((k) => k.id);
    const ks = [...new Set(all.map((x) => x.b.kat))].sort((a, b) => (urut.indexOf(a) + 1 || 99) - (urut.indexOf(b) + 1 || 99));
    const pos = (x) => Math.max(0, x.st), tot = sum(all, pos);
    const kartu = [['Jenis barang', fmtNum(all.length)], ['Total stok', fmtNum(tot) + ' pcs'], ...(modal ? [['Nilai stok (modal)', R(sum(all, (x) => pos(x) * x.modal))]] : []), ['Nilai stok (harga jual)', R(sum(all, (x) => pos(x) * x.jual))], ['Menipis / habis', `${all.filter((x) => x.s === 'restock').length} / ${all.filter((x) => x.s === 'habis').length}`]];
    const w = new Date(), dicetak = `${pad(w.getDate())} ${BULAN[w.getMonth()]} ${w.getFullYear()}, ${pad(w.getHours())}.${pad(w.getMinutes())}`;
    const isi = ks.map((k) => {
      const rows = all.filter((x) => x.b.kat === k).sort((a, b) => a.b.nama.localeCompare(b.b.nama));
      const w = palet(katWarna(k));
      return `<div class="sk-kh" data-kw style="background:${w.kepala}">${esc(namaKat(k))}<span>${rows.length} barang · ${fmtNum(sum(rows, pos))} pcs</span></div>
        <table class="rk-t" style="border-color:${w.garis}"><thead><tr><th class="c" style="background:${w.judul};color:${w.tulisan};width:38px">No</th><th style="background:${w.judul};color:${w.tulisan};width:106px">Barcode</th><th style="background:${w.judul};color:${w.tulisan}">Nama produk</th>${modal ? `<th class="n" style="background:${w.judul};color:${w.tulisan};width:88px">Harga modal</th>` : ''}<th class="n" style="background:${w.judul};color:${w.tulisan};width:88px">Harga jual</th><th class="c" style="background:${w.judul};color:${w.tulisan};width:56px">Stok</th><th class="c" style="background:${w.judul};color:${w.tulisan};width:62px">Status</th></tr></thead><tbody>
        ${rows.map((x, i) => `<tr style="background:${i % 2 ? w.genap : w.ganjil}"><td class="no">${i + 1}</td><td class="bc">${esc(x.b.barcode || '–')}</td><td class="nm">${esc(x.b.nama.toUpperCase())}</td>${modal ? `<td class="n m">${R(x.modal)}</td>` : ''}<td class="n">${x.b.sparepart ? '–' : R(x.jual)}</td><td class="st ${x.s}">${fmtNum(x.st)}</td><td class="stt ${x.s}">${STT[x.s]}</td></tr>`).join('')}</tbody></table>`;
    }).join('');
    const filter = [kats.length ? kats.map(namaKat).join(', ') : 'Semua kategori', { ada: 'hanya yang ada stok', habis: 'hanya yang habis', restock: 'hanya yang menipis', aman: 'hanya yang aman' }[status]].filter(Boolean).join(' · ');
    return `<div class="rk sk"><style>${App.CSS_REKAP}${CSS}</style>
      <div class="rk-h"><img src="${logo}" alt=""><div><b>${esc(T.nama.toUpperCase())}</b>${T.alamat ? `<span>${esc(T.alamat)}</span>` : ''}${T.hp ? `<span>Telp/WhatsApp: ${esc(T.hp)}</span>` : ''}</div>
        <div class="sk-hr"><b>LAPORAN STOK PRODUK</b><i>${esc(filter)}</i><i>Dicetak ${dicetak}</i><i>Petugas: ${esc((App.user() || {}).nama || '-')}</i></div></div>
      <div class="sk-kt">${kartu.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div>
      ${isi || '<div class="rk-empty">Tidak ada barang untuk pilihan ini.</div>'}
      <div class="sk-end"><div class="sk-nt">Total <b>${fmtNum(all.length)} produk</b>, <b>${fmtNum(tot)} pcs</b>.<br>Menipis: stok sama dengan atau di bawah batas minimum.</div><div class="sk-tt">Petugas / penanggung jawab<b>( Owner / Admin )</b></div></div></div>`;
  };

  App.cetakStok = ({ kat = '', status = '' } = {}) => {
    const cur = App.outletId(), outs = App.outletsOf(cur), kelola = App.can('stok.kelola');
    const katOf = (o) => App.katBarang().filter((k) => DB.barang.some((b) => b.kat === k.id && App.diOutlet(b, o)));
    App.modal('🖨️ Cetak PDF stok', `<div class="grid g2">
      <label class="f">Outlet<select id="cs-o">${outs.map((o) => `<option value="${o.id}">${esc(o.nama)}</option>`).join('')}</select></label>
      <label class="f">Barang yang dicetak<select id="cs-s">${[['', 'Semua barang'], ['ada', 'Hanya yang ada stok'], ['restock', 'Hanya yang menipis'], ['habis', 'Hanya yang habis'], ['aman', 'Hanya yang aman']].map(([v, n]) => `<option value="${v}" ${v === status ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <div class="f" style="grid-column:1/-1">Kategori<div class="chips" id="cs-k" style="margin-top:6px;flex-wrap:wrap"></div><span class="small muted">Bisa pilih lebih dari satu.</span></div>
      ${kelola ? '<label class="row" style="grid-column:1/-1"><input type="checkbox" id="cs-m" checked> Tampilkan harga modal</label>' : ''}</div>`, {
      foot: '<button class="btn primary" id="cs-ok">Lihat & cetak</button>',
      onMount: (m, close) => {
        const pilih = new Set(kat ? [kat] : []);
        const draw = () => {
          const ks = katOf($('#cs-o', m).value);
          [...pilih].forEach((k) => { if (!ks.some((x) => x.id === k)) pilih.delete(k); });
          $('#cs-k', m).innerHTML = `<button type="button" class="chip ${pilih.size ? '' : 'on'}" data-k="">Semua kategori</button>` + ks.map((k) => `<button type="button" class="chip ${pilih.has(k.id) ? 'on' : ''}" data-k="${k.id}">${esc(k.nama)}</button>`).join('');
          $$('[data-k]', m).forEach((c) => (c.onclick = () => { const k = c.dataset.k; if (!k) pilih.clear(); else if (pilih.has(k)) pilih.delete(k); else pilih.add(k); draw(); }));
        };
        $('#cs-o', m).onchange = draw; draw();
        $('#cs-ok', m).onclick = () => {
          const o = $('#cs-o', m).value, opt = { kats: [...pilih], status: $('#cs-s', m).value, modal: kelola && $('#cs-m', m).checked };
          close();
          const toko = App.outletName(o).replace(/[^A-Za-z0-9]+/g, '_');
          App.pratinjauRekap(() => App.stokHTML(o, opt), o, dstr(), null, `Stok_${toko}_${dstr()}`, 'Stok ' + App.outletName(o));
        };
      },
    });
  };
})();
