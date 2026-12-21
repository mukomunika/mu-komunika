/* Simulasi Belanja: rokok & aksesoris, harga modal/jual mengikuti harga aktif tiap outlet.
   Jumlah beli disimpan di perangkat ini saja (tidak mengubah stok), lalu bisa disalin / dikirim ke WA. */
'use strict';
(() => {
  const JENIS = [['rokok', 'Rokok'], ['acc', 'Aksesoris']];
  let jenis = 'rokok', simOutlet = '', q = '', hanyaDipilih = false, notaBuka = false;
  const key = (o, k) => `mu_sim_${o}_${k}`;
  const getQty = (o, k) => { try { return JSON.parse(App.ls.get(key(o, k)) || '{}') || {}; } catch (e) { return {}; } };
  const setQty = (o, k, v) => App.ls.set(key(o, k), JSON.stringify(v));

  const salin = async (txt) => {
    try { await navigator.clipboard.writeText(txt); return true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (er) {} ta.remove(); return ok;
    }
  };

  App.views.simulasi = (el) => {
    const cur = App.outletId();
    const outs = App.outletsOf('all');
    if (cur && cur !== 'all') simOutlet = cur;
    if (!outs.some((o) => o.id === simOutlet)) simOutlet = (outs[0] || {}).id || '';
    const o = simOutlet;
    const nmJenis = (JENIS.find((j) => j[0] === jenis) || [])[1];
    const judul = 'Order ' + nmJenis;

    const items = DB.barang.filter((b) => b.kat === jenis && !b.induk && App.diOutlet(b, o))
      .map((b) => { const h = App.hargaAktif(b, o); return { b, cost: h.modal, jual: h.jual, stok: (b.stok || {})[o] || 0 }; })
      .sort((x, y) => x.b.nama.localeCompare(y.b.nama));
    const qty = getQty(o, jenis);
    Object.keys(qty).forEach((id) => { if (!items.some((r) => r.b.id === id) || !(qty[id] > 0)) delete qty[id]; });

    el.innerHTML = `<div class="page-head"><div class="ph-ic">${App.ic('calc', 22)}</div><div><h1>Simulasi Belanja</h1><span class="muted">Hitung belanja ${esc(nmJenis.toLowerCase())} · harga mengikuti ${esc(App.outletName(o))}</span></div><span class="grow"></span>
        <div class="chips">${JENIS.map(([k, n]) => `<span class="chip ${jenis === k ? 'on' : ''}" data-j="${k}">${n}</span>`).join('')}</div></div>
      <div class="grid g4" style="margin-bottom:14px">
        <div class="stat"><div class="lbl">Item dipilih</div><div class="val" id="s-n">0</div></div>
        <div class="stat"><div class="lbl">Total belanja (cost)</div><div class="val" id="s-c">Rp0</div></div>
        <div class="stat"><div class="lbl">Perkiraan omset</div><div class="val" id="s-o">Rp0</div></div>
        <div class="stat"><div class="lbl">Perkiraan profit</div><div class="val" id="s-p">Rp0</div></div></div>
      <div class="sim-wrap"><div class="card"><div class="row" style="margin-bottom:10px;flex-wrap:wrap">
        ${cur === 'all' ? `<select id="s-out">${outs.map((x) => `<option value="${x.id}" ${x.id === o ? 'selected' : ''}>${esc(x.nama)}</option>`).join('')}</select>` : ''}
        <input id="s-q" placeholder="Cari nama ${esc(nmJenis.toLowerCase())}…" value="${esc(q)}" style="flex:1;min-width:160px">
        <label class="row small" style="gap:6px;cursor:pointer"><input type="checkbox" id="s-f" ${hanyaDipilih ? 'checked' : ''}> Hanya yang dibeli</label>
        <button class="btn" id="s-reset">${App.ic('trash', 15)} Kosongkan</button>
        <button class="btn" id="s-copy">${App.ic('copy', 15)} Salin teks</button>
        <button class="btn primary" id="s-wa">${App.ic('whatsapp', 15)} Kirim WA</button></div>
      <div class="tbl-wrap"><table class="t sim-t"><thead><tr><th>Product name</th><th class="num">Stok</th><th class="num" style="width:96px">Buy</th><th class="num">Cost</th><th class="num">Unit price</th><th class="num">Total cost</th><th class="num">Omset</th></tr></thead><tbody>
      ${items.map((r) => `<tr data-row="${r.b.id}" data-nm="${esc(r.b.nama.toLowerCase())}"><td><b>${esc(r.b.nama)}</b></td><td class="num">${r.stok}</td>
        <td class="num"><input class="sim-q" type="number" min="0" inputmode="numeric" data-q="${r.b.id}" value="${qty[r.b.id] || ''}" placeholder="0"></td>
        <td class="num">${rp(r.cost)}</td><td class="num"><b>${rp(r.jual)}</b></td><td class="num" data-tc="${r.b.id}">-</td><td class="num sim-om" data-om="${r.b.id}">Rp0</td></tr>`).join('') || `<tr><td colspan="7" class="muted">Belum ada data ${esc(nmJenis.toLowerCase())} di outlet ini.</td></tr>`}
      </tbody><tfoot><tr><td colspan="2">Total</td><td class="num" id="f-n">0</td><td></td><td></td><td class="num" id="f-c">Rp0</td><td class="num" id="f-o">Rp0</td></tr></tfoot></table></div></div>
      <aside class="card sim-nota${notaBuka ? ' buka' : ''}" id="sim-nota">
        <button type="button" class="sn-head" id="sn-head" aria-expanded="${notaBuka}">${App.ic('receipt', 18)}<span><b>Nota Belanja ${esc(nmJenis)}</b><small id="sn-sub"></small></span><b class="sn-htot" id="sn-htot"></b><i class="sn-arr">${App.ic('chevd', 16)}</i></button>
        <div class="sn-body"><div class="sn-list" id="sn-list"></div>
          <div class="sn-tot"><span>Total belanja</span><b id="sn-tot">Rp0</b></div></div></aside></div>`;

    const filter = () => {
      const s = q.trim().toLowerCase();
      $$('[data-row]', el).forEach((tr) => { const id = tr.dataset.row; tr.style.display = (!s || tr.dataset.nm.includes(s)) && (!hanyaDipilih || qty[id] > 0) ? '' : 'none'; });
    };
    const dipilih = () => items.filter((r) => qty[r.b.id] > 0);
    /* nota di samping: daftar barang yang akan dibeli, ikut berubah saat jumlah diisi */
    const gambarNota = (n, c, baru) => {
      const L = dipilih(), box = $('#sn-list', el), atas = box.scrollTop;
      box.innerHTML = L.map((r) => { const id = r.b.id, k = qty[id]; return `<div class="sn-it${id === baru ? ' baru' : ''}" data-sn="${esc(id)}"><div class="sn-nm"><b>${esc(r.b.nama)}</b><button type="button" data-nx="${esc(id)}" title="Hapus dari nota" aria-label="Hapus ${esc(r.b.nama)}">×</button></div>
          <div class="sn-row"><span class="sn-qty"><button type="button" data-nm="${esc(id)}" aria-label="Kurangi">−</button><b>${fmtNum(k)}</b><button type="button" data-np="${esc(id)}" aria-label="Tambah">+</button></span><small>× ${rp(r.cost)}${jenis === 'rokok' ? `<br>${satuan(k)}` : ''}</small><b class="sn-sub">${rp(k * r.cost)}</b></div></div>`; }).join('')
        || '<p class="sn-kosong">Belum ada barang.<br>Isi jumlah di kolom Buy, barangnya muncul di sini.</p>';
      box.scrollTop = atas;
      const it = baru && $$('[data-sn]', box).find((x) => x.dataset.sn === baru);
      if (it) { const a = it.offsetTop - box.offsetTop; if (a < box.scrollTop) box.scrollTop = a; else if (a + it.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = a + it.offsetHeight - box.clientHeight; }
      $('#sn-sub', el).textContent = `${L.length} item · ${fmtNum(n)} pcs`;
      $('#sn-tot', el).textContent = $('#sn-htot', el).textContent = rp(c);
    };
    const ubah = (id, v) => {
      if (v > 0) qty[id] = v; else delete qty[id];
      setQty(o, jenis, qty);
      const inp = $$('[data-q]', el).find((x) => x.dataset.q === id); if (inp) inp.value = qty[id] || '';
      hitung(id); filter();
    };
    const hitung = (baru) => {
      let n = 0, c = 0, om = 0;
      items.forEach((r) => {
        const k = qty[r.b.id] || 0; const tc = k * r.cost, to = k * r.jual;
        n += k; c += tc; om += to;
        const a = $(`[data-tc="${r.b.id}"]`, el), b = $(`[data-om="${r.b.id}"]`, el);
        if (a) a.textContent = k ? rp(tc) : '-';
        if (b) b.textContent = rp(to);
        const tr = $(`[data-row="${r.b.id}"]`, el); if (tr) tr.classList.toggle('sim-on', k > 0);
      });
      $('#s-n', el).textContent = `${dipilih().length} item · ${fmtNum(n)} pcs`;
      $('#s-c', el).textContent = rp(c); $('#s-o', el).textContent = rp(om); $('#s-p', el).textContent = rp(om - c);
      $('#f-n', el).textContent = fmtNum(n); $('#f-c', el).textContent = rp(c); $('#f-o', el).textContent = rp(om);
      gambarNota(n, c, baru);
    };
    /* rokok: 10 bungkus = 1 slop, sisanya bungkus (mis. 15 = 1 Slop 5 Bungkus) */
    const satuan = (n) => {
      if (jenis !== 'rokok') return String(n);
      const sl = Math.floor(n / 10), bk = n % 10;
      return [sl ? `${sl} Slop` : '', bk ? `${bk} Bungkus` : ''].filter(Boolean).join(' ');
    };
    const teks = () => {
      const L = dipilih();
      const c = sum(L, (r) => qty[r.b.id] * r.cost);
      return `*${judul}*\n${App.outletName(o)}\n\n${L.map((r) => `${r.b.nama} = ${satuan(qty[r.b.id])}`).join('\n')}\n\n*Total Belanja: ${rp(c)}*`;
    };

    $$('[data-j]', el).forEach((c) => (c.onclick = () => { jenis = c.dataset.j; App.views.simulasi(el); }));
    const so = $('#s-out', el); if (so) so.onchange = () => { simOutlet = so.value; App.views.simulasi(el); };
    $('#s-q', el).oninput = (e) => { q = e.target.value; filter(); };
    $('#s-f', el).onchange = (e) => { hanyaDipilih = e.target.checked; filter(); };
    $$('[data-q]', el).forEach((inp) => {
      inp.oninput = () => { const v = Math.max(0, Math.floor(+inp.value || 0)); if (v) qty[inp.dataset.q] = v; else delete qty[inp.dataset.q]; setQty(o, jenis, qty); hitung(inp.dataset.q); };
      inp.onfocus = () => inp.select();
      inp.onkeydown = (e) => { if (e.key === 'Enter') { const all = $$('[data-q]', el).filter((x) => x.closest('tr').style.display !== 'none'); const nx = all[all.indexOf(inp) + 1]; if (nx) nx.focus(); } };
    });
    $('#sn-list', el).onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const { nx, nm, np } = b.dataset;
      if (nx) ubah(nx, 0); else if (nm) ubah(nm, (qty[nm] || 0) - 1); else if (np) ubah(np, (qty[np] || 0) + 1);
    };
    $('#sn-head', el).onclick = () => { notaBuka = !notaBuka; $('#sim-nota', el).classList.toggle('buka', notaBuka); $('#sn-head', el).setAttribute('aria-expanded', notaBuka); };
    $('#s-reset', el).onclick = async () => {
      if (!dipilih().length) return;
      if (!(await App.ask(`Kosongkan semua jumlah beli ${nmJenis.toLowerCase()}?`, { ok: 'Kosongkan', danger: true }))) return;
      setQty(o, jenis, {}); App.views.simulasi(el);
    };
    $('#s-copy', el).onclick = async () => {
      if (!dipilih().length) return toast('Isi jumlah beli dulu', 'bad');
      const ok = await salin(teks());
      toast(ok ? 'Teks order disalin — tinggal tempel di WhatsApp' : 'Tidak bisa menyalin di perangkat ini', ok ? 'good' : 'bad');
    };
    $('#s-wa', el).onclick = () => {
      if (!dipilih().length) return toast('Isi jumlah beli dulu', 'bad');
      window.open(`https://wa.me/?text=${encodeURIComponent(teks())}`, '_blank', 'noopener');
    };
    hitung(); filter();
  };
})();
