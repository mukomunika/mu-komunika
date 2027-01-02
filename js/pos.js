/* Kasir POS (barang + PPOB custom), BRILink / Bank, Service HP */
'use strict';
(() => {
  let S = null; /* state transaksi yang sedang disimpan (dipakai mesin compute/save) */
  let SAL = {}; /* saldo kanal outlet aktif (untuk label dropdown) */
  const newState = (menu) => ({
    menu, nominal: 0, admin: 0, adminManual: false, kanalMasuk: 'cash', kanalKeluar: '', tujuan: {}, pelangganId: null, simpanPlg: false, produkId: null, serverId: '', sn: '', cart: [], bayar: 0,
    service: { garansi: '7 hari' }, jenisFilter: '', opFilter: '', catatan: '', hp: '', sumber: 'saldo', biayaSrv: 0, biayaSrvManual: false,
    /* cara bayar admin: cash | lebihan | potong | split ; split = sebagian tunai + sebagian QRIS */
    adminVia: 'cash', adminCash: 0, adminQris: 0, adminQrisKanal: 'qris',
    /* potongan admin bank / e-wallet (memotong saldo & laba) */
    biayaBank: 0, biayaBankManual: false,
    /* custom modal / laba */
    customOn: false, cMode: '', cVal: 0,
    /* kasir POS: diskon & bayar split (tunai + QRIS) */
    diskon: 0, split: null,
  });
  const bankKanal = () => App.kanalAktif().filter((k) => k.tipe === 'bank');
  const ewKanal = () => App.kanalAktif().filter((k) => k.tipe === 'ewallet');
  const masukKanal = () => App.kanalAktif().filter((k) => k.tipe !== 'server');
  const qrisKanal = () => App.kanalAktif().filter((k) => ['qris', 'edc', 'bank', 'ewallet'].includes(k.tipe));
  const servers = () => App.kanalAktif().filter((k) => k.tipe === 'server');
  const opt = (list, val, ph) => (ph ? `<option value="">${ph}</option>` : '') + list.map((k) => `<option value="${esc(k.id ?? k)}" ${String(k.id ?? k) === String(val) ? 'selected' : ''}>${esc(k.nama ?? k)}</option>`).join('');
  const optK = (list, val, ph) => App.kanalOpts(list, val, SAL, ph);
  /* semua akun di menu Aset Digital (bank, e-wallet, server pulsa, EDC/QRIS), dikelompokkan */
  /* cari pelanggan dari nomor rekening / akun (angka saja dibandingkan) */
  App.cariRekening = (nomor) => { const d = String(nomor || '').replace(/\D/g, ''); if (d.length < 4) return null; for (const p of DB.pelanggan) for (const a of p.akun || []) if (String(a.nomor).replace(/\D/g, '') === d) return { p, akun: a }; return null; };
  const asetOpts = (val, ph) => (ph ? `<option value="">${ph}</option>` : '') + ['bank', 'ewallet', 'server'].map((g) => { const ls = App.kanalAktif().filter((k) => k.tipe !== 'cash' && !k.nonaktif && App.grupKanal(k) === g); return ls.length ? `<optgroup label="${GRUP_ASET[g].ic} ${GRUP_ASET[g].nama}">${App.kanalOpts(ls, val, SAL)}</optgroup>` : ''; }).join('');
  /* daftar bank tujuan: bank umum + akun-akun di Aset Digital */
  const tujuanOpts = (val) => { const akun = App.kanalAktif().filter((k) => !['cash', 'qris', 'edc'].includes(k.tipe)).map((k) => k.nama); const umum = BANKS.filter((b) => b !== 'Lainnya'); const ekstra = [...new Set(akun.filter((n) => !umum.some((b) => b.toLowerCase() === n.toLowerCase())))]; const o = (n) => `<option ${n === val ? 'selected' : ''}>${esc(n)}</option>`; return `<optgroup label="🏦 Bank">${umum.map(o).join('')}</optgroup>${ekstra.length ? `<optgroup label="💼 Akun di Aset Digital">${ekstra.map(o).join('')}</optgroup>` : ''}<optgroup label="Lainnya">${o('Lainnya')}</optgroup>`; };
  const curOutlet = () => { const o = App.outletId(); return o === 'all' ? null : o; };
  const isItemMenu = () => ITEM_MENU.includes(S.menu);
  const barangOf = (id) => DB.barang.find((x) => x.id === id);
  const needOutlet = (el, judul) => { el.innerHTML = `<div class="card"><h2>${judul}</h2><p>Pilih outlet di bagian atas untuk mulai bertransaksi.</p></div>`; };
  const shiftAlert = (outlet) => {
    const u = App.user();
    return App.openShift(outlet) ? '' : `<div class="alert warn">⚠️ <div>Kas laci outlet ini belum dibuka. ${u.role === 'kasir' ? 'Buka kas dulu sebelum bertransaksi.' : 'Transaksi tetap bisa dicatat, tapi rekap kas tidak akurat.'} <a href="#kas">Buka kas laci →</a></div></div>`;
  };
  const blocked = (outlet) => App.user().role === 'kasir' && !App.openShift(outlet);
  const KAT_IC = { rokok: 'rokok', keteng: 'keteng', acc: 'headphones', perdana: 'sim', voucher: 'ticket', service: 'wrench', sp: 'zap' };
  const katIc = (k) => KAT_IC[k] || 'box';

  /* =====================================================================
     KASIR POS — tampilan: bar PPOB custom (item · sumber · modal · jual · voucher),
     riwayat PPOB, cari barang + tab kategori, daftar barang, keranjang & pembayaran.
     ===================================================================== */
  let K = null;
  App.keranjangIsi = () => !!(K && K.cart && K.cart.length);
  const newK = (outlet) => ({ outlet, cart: [], diskon: 0, q: '', tab: 'all', bar: true, p: { nama: '', sumber: '', modal: 0, jual: 0, voucher: false, vb: '' } });

  /* riwayat item PPOB untuk tombol cepat (dari keranjang PPOB & transaksi SP lama) */
  const ppobHist = (outlet) => {
    const seen = new Set(), out = [];
    const push = (nama, jual, modal, sumber, vb) => { if (!nama) return; const k = nama.toLowerCase() + '|' + jual; if (seen.has(k)) return; seen.add(k); out.push({ nama, jual, modal, sumber, vb }); };
    DB.transaksi.filter((t) => t.outletId === outlet && t.status !== 'batal').sort((a, b) => b.waktu.localeCompare(a.waktu)).slice(0, 600).forEach((t) => {
      (t.items || []).forEach((i) => { if (i.ppob) push(i.nama, i.harga, i.paketModal || 0, i.serverId || '', i.custom ? i.barangId : ''); });
      if (['pulsa', 'paket', 'token', 'tagihan', 'voucher'].includes(t.menu) && t.produkNama) push(t.produkNama, t.total, t.modal - (t.biayaServer || 0), t.serverId || '', '');
    });
    return out;
  };
  /* sumber saldo PPOB: server pulsa, e-wallet, bank — dikelompokkan & bersaldo */
  const sumberOpts = (val) => `<option value="">- Sumber Saldo (Chip / Bank…)</option>${[['server', 'Server Pulsa / Chip'], ['ewallet', 'E-Wallet'], ['bank', 'Bank']].map(([tp, nm]) => { const ls = App.kanalAktif().filter((k) => k.tipe === tp); return ls.length ? `<optgroup label="${nm}">${ls.map((k) => `<option value="${k.id}" ${k.id === val ? 'selected' : ''}>${esc(App.kanalLabel(k, SAL))}</option>`).join('')}</optgroup>` : ''; }).join('')}`;

  App.views.pos = (el) => {
    const outlet = curOutlet();
    if (!outlet) return needOutlet(el, 'Kasir POS');
    if (!K || K.outlet !== outlet) K = newK(outlet);
    SAL = App.saldoNow(outlet).saldo;
    const hist = ppobHist(outlet);
    const blanks = DB.barang.filter((b) => b.blank && App.diOutlet(b, outlet));
    const prodSP = DB.produkSP.filter((p) => p.aktif !== false);
    const P = K.p;
    const kats = App.katBarang().filter((k) => k.id !== 'service' && DB.barang.some((b) => b.kat === k.id && !b.blank && !b.sparepart && App.diOutlet(b, outlet)));
    el.innerHTML = `${shiftAlert(outlet)}
      <div class="k-bar" ${K.bar ? '' : 'hidden'}>
        <div class="k-row">
          <label class="f">Item<input id="kp-n" list="kp-dl" placeholder="Token 20k" value="${esc(P.nama)}" autocomplete="off"></label>
          <label class="f">Sumber<select id="kp-s">${sumberOpts(P.sumber)}</select></label>
          <label class="f">Modal<input id="kp-m" inputmode="numeric" autocomplete="off" placeholder="0" value="${P.modal || ''}"></label>
          <label class="f">Jual<input id="kp-j" inputmode="numeric" autocomplete="off" placeholder="0" value="${P.jual || ''}"></label>
          <div class="k-vc">Voucher<span class="sw" id="kp-v"><span class="switch ${P.voucher ? 'on' : ''}"></span>Pake Voucher?</span></div>
          <button class="k-add" id="kp-add" title="Masukkan ke keranjang" aria-label="Tambah item PPOB">${App.ic('plus', 22)}</button>
        </div>
        ${P.voucher ? `<div class="k-vsel"><b class="small">Voucher blank:</b>${blanks.length ? `<select id="kp-vb">${blanks.map((b) => `<option value="${b.id}" ${b.id === P.vb ? 'selected' : ''}>${esc(b.nama)} — stok ${b.stok[outlet] || 0}</option>`).join('')}</select><span class="small muted">Stok voucher blank berkurang 1 per item; modal voucher (FIFO) ditambah modal paket.</span>` : '<span class="small muted">Belum ada stok voucher blank. Tambahkan barang kategori Voucher Fisik dengan centang <b>Voucher blank</b> di Produk & Stok.</span>'}</div>` : ''}
        <datalist id="kp-dl">${[...new Map([...hist.map((h) => [h.nama.toLowerCase(), h.nama]), ...prodSP.map((p) => [p.nama.toLowerCase(), p.nama])]).values()].slice(0, 300).map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
        <div class="k-hist"><b>HISTORY:</b><div class="k-chips">${hist.slice(0, 24).map((h, i) => `<button type="button" class="k-chip" data-h="${i}" title="${esc(h.nama)}"><small>${esc(h.nama)}</small><b>${rp(h.jual)}</b></button>`).join('') || '<span class="small muted">Belum ada riwayat item PPOB.</span>'}</div>
          <button type="button" class="k-link" id="kp-all">Lihat semua</button><button type="button" class="k-mini" id="kp-hide">${App.ic('chevu', 12)} Ciutkan</button></div>
      </div>
      <div class="k-main">
        <div class="k-left">
          <div class="k-search"><div class="k-sbox"><label class="k-sin">${App.ic('search', 17)}<input id="k-q" placeholder="Cari barang, scan barcode…" value="${esc(K.q)}" autocomplete="off"></label><button type="button" class="k-scan" id="k-scan" title="Scan barcode barang">${App.ic('barcode', 18)}<span>Scan</span></button>${K.bar ? '' : `<button type="button" class="k-mini" id="kp-show">${App.ic('chevd', 12)} Tampilkan PPOB</button>`}</div>
            <div class="k-tabs"><button type="button" class="k-tab ${K.tab === 'all' ? 'on' : ''}" data-tab="all">${App.ic('layers', 16)} Semua Barang</button>${kats.map((k) => `<button type="button" class="k-tab ${K.tab === k.id ? 'on' : ''}" data-tab="${k.id}">${App.ic(katIc(k.id), 15)} ${esc(k.nama)}</button>`).join('')}</div></div>
          <div class="k-list" id="k-list"></div>
        </div>
        <div class="k-cart" id="k-cart"></div>
      </div>`;
    App.moneyInputs(el);
    if (blocked(outlet)) { $('#k-list', el).innerHTML = '<p class="muted">Kasir aktif setelah kas laci dibuka.</p>'; return; }
    /* bar PPOB */
    const fillP = (h) => { Object.assign(P, { nama: h.nama, sumber: h.sumber || P.sumber, modal: h.modal || 0, jual: h.jual || 0 }); if (h.vb) { P.voucher = true; P.vb = h.vb; } App.views.pos(el); setTimeout(() => $('#kp-j') && $('#kp-j').focus(), 0); };
    $('#kp-n', el).oninput = (e) => (P.nama = e.target.value);
    $('#kp-n', el).onchange = (e) => {
      const v = e.target.value.trim().toLowerCase();
      const h = hist.find((x) => x.nama.toLowerCase() === v);
      const ps = prodSP.find((x) => x.nama.toLowerCase() === v);
      if (h) fillP(h); else if (ps) fillP({ nama: ps.nama, sumber: ps.serverId, modal: ps.modal, jual: ps.jual });
    };
    $('#kp-s', el).onchange = (e) => (P.sumber = e.target.value);
    $('#kp-m', el).addEventListener('input', (e) => (P.modal = num(e.target.value)));
    $('#kp-j', el).addEventListener('input', (e) => (P.jual = num(e.target.value)));
    $('#kp-j', el).addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#kp-add', el).click(); });
    $('#kp-v', el).onclick = () => { P.voucher = !P.voucher; if (P.voucher && !P.vb) P.vb = (blanks[0] || {}).id || ''; App.views.pos(el); };
    if ($('#kp-vb', el)) $('#kp-vb', el).onchange = (e) => (P.vb = e.target.value);
    $('#kp-add', el).onclick = async () => {
      if (!P.nama.trim()) return toast('Isi nama item (mis. Token 20k)', 'bad');
      if (!P.jual) return toast('Isi harga jual', 'bad');
      if (P.modal && !P.sumber) return toast('Pilih sumber saldo yang dipotong', 'bad');
      /* cegah salah ketik modal (mis. 5.140 untuk token 50K) — modal terlalu kecil / lebih besar dari harga jual */
      if (!P.voucher && P.modal && (P.modal * 3 < P.jual || P.modal > P.jual * 1.2)) {
        if (!(await App.ask(`Modal ${rp(P.modal)} untuk harga jual ${rp(P.jual)} terlihat tidak wajar (salah ketik?). Tetap masukkan?`, { ok: 'Ya, sudah benar' }))) { setTimeout(() => $('#kp-m') && $('#kp-m').focus(), 0); return; }
      }
      const it = { ppob: true, nama: P.nama.trim(), kat: P.voucher ? 'voucher' : 'sp', qty: 1, harga: P.jual, paketModal: P.modal || 0, serverId: P.sumber || undefined };
      if (P.voucher) {
        const b = barangOf(P.vb);
        if (!b) return toast('Pilih stok voucher blank', 'bad');
        if (qtyInK(b.id) + 1 > (b.stok[outlet] || 0)) return toast('Stok voucher blank habis', 'bad');
        Object.assign(it, { barangId: b.id, custom: true });
      }
      K.cart.push(it);
      const isTok = App.isTokenItem(it);
      K.p = { nama: '', sumber: P.sumber, modal: 0, jual: 0, voucher: false, vb: P.vb };
      App.views.pos(el);
      if (isTok) App.formToken(it, () => drawCart(el, outlet)); else setTimeout(() => $('#kp-n') && $('#kp-n').focus(), 0);
    };
    $$('[data-h]', el).forEach((b) => (b.onclick = () => fillP(hist[+b.dataset.h])));
    $('#kp-all', el).onclick = () => allHist(hist, fillP);
    $('#kp-hide', el).onclick = () => { K.bar = false; App.views.pos(el); };
    if ($('#kp-show', el)) $('#kp-show', el).onclick = () => { K.bar = true; App.views.pos(el); };
    /* daftar barang */
    $('#k-q', el).oninput = (e) => { K.q = e.target.value; drawList(el, outlet); };
    $('#k-q', el).onkeydown = (e) => {
      if (e.key !== 'Enter') return;
      const q = K.q.trim(); if (!q) return;
      e.preventDefault();
      const b = App.cariBarcode(q, outlet) || (listOf(outlet).length === 1 ? listOf(outlet)[0] : null);
      if (b) { addBarang(b, outlet); K.q = ''; e.target.value = ''; drawList(el, outlet); return; }
      if (/^\S{4,}$/.test(q) && /\d/.test(q)) { K.q = ''; e.target.value = ''; drawList(el, outlet); scanPos(q, outlet, el); }
    };
    $('#k-scan', el).onclick = () => { const i = $('#k-q', el); i.focus(); i.select(); toast('Silakan scan barcode barang'); };
    /* mesin scan: barang langsung masuk keranjang walau kursor tidak di kolom cari */
    App.pasangScanner('pos', (code) => { if (location.hash.replace('#', '').split('?')[0] !== 'pos' || !$('#k-list') || blocked(App.outletId())) return false; scanPos(code, App.outletId(), $('#view')); return true; });
    $$('[data-tab]', el).forEach((b) => (b.onclick = () => { K.tab = b.dataset.tab; $$('[data-tab]', el).forEach((x) => x.classList.toggle('on', x === b)); drawList(el, outlet); }));
    drawList(el, outlet);
    drawCart(el, outlet);
  };
  /* hasil scan barcode di kasir */
  const scanPos = (code, outlet, el) => {
    const masuk = (x) => {
      if (x.sparepart) return toast(x.nama + ' adalah sparepart (dipakai di Service)', 'bad');
      const n = qtyInK(x.id); addBarang(x, outlet);
      if (qtyInK(x.id) > n) toast('✓ ' + x.nama + ' masuk keranjang', 'good');
      drawList(el, outlet);
    };
    const b = App.cariBarcode(code, outlet);
    if (b) return masuk(b);
    App.pilihBarangBarcode(code, outlet, masuk);
  };
  const qtyInK = (id) => sum(K.cart.filter((c) => c.barangId === id), (c) => c.qty);
  const listOf = (outlet) => {
    const q = K.q.trim().toLowerCase();
    return DB.barang.filter((b) => !b.sparepart && !b.blank && App.diOutlet(b, outlet) && App.inScope(b.kat, K.tab) && (!q || b.nama.toLowerCase().includes(q) || String(b.barcode || '').toLowerCase().includes(q))).sort((a, b) => a.nama.localeCompare(b.nama));
  };
  function drawList(el, outlet) {
    const box = $('#k-list', el); if (!box) return;
    const all = listOf(outlet), items = all.slice(0, 250);
    box.innerHTML = items.map((b) => {
      const st = App.stokJual(b, outlet), own = Math.max(0, b.stok[outlet] || 0);
      const ind = b.isi > 0 ? App.indukKeteng(b) : null;
      const cls = st <= 0 ? 'h' : own <= (b.min || 0) && !ind ? 'r' : '';
      return `<button type="button" class="k-item ${st <= 0 ? 'off' : ''}" data-b="${b.id}"><span class="k-iic">${App.ic(katIc(b.kat), 19)}</span><span><b>${esc(b.nama)}</b><span class="st ${cls}">Stok: ${ind ? `${own} btg + ${Math.max(0, ind.stok[outlet] || 0)} bks` : st}</span></span><span class="k-price">${rp(App.hargaAktif(b, outlet).jual).replace('Rp', 'Rp ')}</span></button>`;
    }).join('') + (all.length > items.length ? `<p class="small muted" style="text-align:center">${all.length - items.length} barang lainnya — ketik nama untuk mencari.</p>` : '') || '<p class="muted" style="text-align:center;padding:30px">Barang tidak ditemukan.</p>';
    $$('[data-b]', box).forEach((x) => (x.onclick = () => { addBarang(barangOf(x.dataset.b), outlet); }));
  }
  function addBarang(b, outlet) {
    const st = App.stokJual(b, outlet);
    if (qtyInK(b.id) + 1 > st) return toast(st <= 0 ? 'Stok habis' : 'Stok tidak cukup', 'bad');
    const c = K.cart.find((x) => x.barangId === b.id && !x.custom);
    if (c) c.qty++; else K.cart.push({ barangId: b.id, nama: b.nama, kat: b.kat, qty: 1, harga: App.hargaAktif(b, outlet).jual });
    drawCart($('#view'), outlet);
  }
  function drawCart(el, outlet) {
    const box = $('#k-cart', el); if (!box) return;
    const showLaba = App.can('laporan');
    const sub = sum(K.cart, (i) => i.harga * i.qty);
    K.diskon = Math.min(K.diskon, sub);
    box.innerHTML = `<div class="kc-h">${App.ic('cart', 18)}<b>Keranjang</b><span class="kc-n">${sum(K.cart, (i) => i.qty)} Item</span></div>
      <div class="kc-body">${K.cart.length ? K.cart.map((i, x) => `<div class="kc-it"><div><b>${esc(i.nama)}</b><div class="sub">${i.ppob ? `${i.custom ? 'Voucher fisik · ' : 'PPOB · '}${i.serverId ? esc(App.kanalNama(i.serverId)) : 'tanpa sumber'}${showLaba ? ' · modal ' + fmtNum(i.paketModal) : ''}` : `${i.qty} × ${fmtNum(i.harga)}`}</div>${App.isTokenItem(i) ? `<button type="button" class="kc-tok ${i.token && i.token.sn ? 'ok' : ''}" data-tok="${x}">⚡ ${i.token && i.token.sn ? 'SN ' + esc(fmtToken(i.token.sn)) : 'Isi SN token / struk PLN'}</button>` : ''}</div><div class="amt">${rp(i.harga * i.qty)}</div>
        <div class="kc-q"><button type="button" data-dec="${x}" aria-label="Kurangi">${App.ic('minus', 13)}</button><b>${i.qty}</b><button type="button" data-inc="${x}" aria-label="Tambah">${App.ic('plus', 13)}</button></div><div style="text-align:right"><span class="kc-q"><button type="button" class="del" data-del="${x}" aria-label="Hapus">${App.ic('trash', 13)}</button></span></div></div>`).join('') : `<div class="kc-empty">${App.ic('cart', 34)}Keranjang Kosong</div>`}</div>
      <div class="kc-foot"><div class="kc-ln"><span>Subtotal</span><span class="v">${rp(sub)}</span></div>
        <div class="kc-ln disk"><span>${App.ic('tag', 13)} Diskon</span><input id="kc-d" data-money inputmode="numeric" value="${K.diskon || ''}" placeholder="0"></div>
        <div class="kc-tot"><span>Grand Total</span><b id="kc-gt">${rp(sub - K.diskon)}</b></div>
        <div class="kc-pay"><button class="btn primary" data-pay="cash" ${K.cart.length ? '' : 'disabled'}>${App.ic('cash', 16)} Bayar Cash</button><button class="btn c-blue" data-pay="qris" ${K.cart.length ? '' : 'disabled'}>${App.ic('qr', 16)} QRIS</button><button class="btn c-purple" data-pay="split" ${K.cart.length ? '' : 'disabled'}>${App.ic('split', 16)} Split</button></div></div>`;
    App.moneyInputs(box);
    $('#kc-d', box).addEventListener('input', (e) => { K.diskon = Math.min(num(e.target.value), sub); $('#kc-gt', box).textContent = rp(sub - K.diskon); });
    $$('[data-dec]', box).forEach((b) => (b.onclick = () => { const i = K.cart[+b.dataset.dec]; i.qty--; if (i.qty <= 0) K.cart.splice(+b.dataset.dec, 1); drawCart(el, outlet); }));
    $$('[data-inc]', box).forEach((b) => (b.onclick = () => {
      const i = K.cart[+b.dataset.inc];
      if (i.barangId) { const br = barangOf(i.barangId); const st = i.custom ? (br.stok[outlet] || 0) : App.stokJual(br, outlet); if (qtyInK(i.barangId) + 1 > st) return toast('Stok tidak cukup', 'bad'); }
      i.qty++; drawCart(el, outlet);
    }));
    $$('[data-del]', box).forEach((b) => (b.onclick = () => { K.cart.splice(+b.dataset.del, 1); drawCart(el, outlet); }));
    $$('[data-tok]', box).forEach((b) => (b.onclick = () => App.formToken(K.cart[+b.dataset.tok], () => drawCart(el, outlet))));
    $$('[data-pay]', box).forEach((b) => (b.onclick = () => bayar(b.dataset.pay, outlet)));
  }
  /* semua riwayat PPOB (cari & pilih) */
  function allHist(hist, pick) {
    App.modal('Riwayat item PPOB', `<input id="ah-q" placeholder="Cari item…" style="width:100%;margin-bottom:10px"><div class="tbl-wrap" style="max-height:60vh"><table class="t"><thead><tr><th>Item</th><th>Sumber</th>${App.can('laporan') ? '<th class="num">Modal</th>' : ''}<th class="num">Jual</th></tr></thead><tbody id="ah-b"></tbody></table></div>`, {
      wide: true,
      onMount: (m, close) => {
        const draw = () => {
          const q = $('#ah-q', m).value.toLowerCase();
          const ls = hist.map((h, i) => [h, i]).filter(([h]) => !q || h.nama.toLowerCase().includes(q));
          $('#ah-b', m).innerHTML = ls.map(([h, i]) => `<tr data-i="${i}" style="cursor:pointer"><td><b>${esc(h.nama)}</b>${h.vb ? ' <span class="badge">voucher</span>' : ''}</td><td class="small">${h.sumber ? esc(App.kanalNama(h.sumber)) : '-'}</td>${App.can('laporan') ? `<td class="num">${fmtNum(h.modal)}</td>` : ''}<td class="num">${fmtNum(h.jual)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Tidak ada.</td></tr>';
          $$('[data-i]', m).forEach((tr) => (tr.onclick = () => { close(); pick(hist[+tr.dataset.i]); }));
        };
        $('#ah-q', m).oninput = draw; draw(); $('#ah-q', m).focus();
      },
    });
  }
  /* pembayaran: tunai (kembalian) · QRIS · split tunai + QRIS; owner/admin bisa custom laba */
  function bayar(mode, outlet) {
    if (!K.cart.length) return;
    const sub = sum(K.cart, (i) => i.harga * i.qty), gt = sub - K.diskon;
    const showLaba = App.can('laporan');
    const qk = qrisKanal();
    const defQ = (qk.find((k) => k.tipe === 'qris') || qk[0] || {}).id;
    App.modal(mode === 'cash' ? 'Bayar Cash' : mode === 'qris' ? 'Bayar QRIS' : 'Split Bill (Tunai + QRIS)', `<div class="kc-tot" style="margin-top:0"><span>Grand Total</span><b>${rp(gt)}</b></div>
      ${mode === 'cash' ? `<label class="f">Uang diterima<input class="big" id="py-u" data-money inputmode="numeric" placeholder="${fmtNum(gt)}"></label><div class="chips" style="margin-top:8px">${[...new Set([gt, Math.ceil(gt / 10000) * 10000, Math.ceil(gt / 50000) * 50000, Math.ceil(gt / 100000) * 100000])].filter((v) => v >= gt).map((v) => `<span class="chip" data-u="${v}">${v === gt ? 'Uang pas' : fmtNum(v)}</span>`).join('')}</div><div class="kc-ln" style="margin-top:12px"><span>Kembalian</span><span class="v" id="py-k">${rp(0)}</span></div>` : ''}
      ${mode === 'qris' ? `<label class="f">QRIS / rekening penerima<select id="py-q">${optK(qk, defQ)}</select></label>` : ''}
      ${mode === 'split' ? `<div class="grid g2"><label class="f">Dibayar tunai<input id="py-c" data-money inputmode="numeric" placeholder="0"></label><label class="f">Dibayar QRIS<input id="py-s" data-money inputmode="numeric" placeholder="0"></label><label class="f" style="grid-column:1/-1">QRIS masuk ke<select id="py-q">${optK(qk, defQ)}</select></label></div>` : ''}
      <label class="f" style="margin-top:10px">Catatan (opsional)<input id="py-n"></label>
      ${showLaba ? `<div class="custom-box"><label class="row small"><input type="checkbox" id="py-co"> <b>Custom laba transaksi ini</b></label><div id="py-cw" class="hidden" style="margin-top:8px"><label class="f">Laba<input id="py-cl" data-money></label><p class="small muted" style="margin:4px 0 0" id="py-ci"></p></div></div>` : ''}`, {
      foot: `<button class="btn primary" id="py-ok">${App.ic('check', 16)} Simpan & cetak struk</button>`,
      onMount: (m, close) => {
        App.moneyInputs(m);
        const u = $('#py-u', m);
        const kem = () => { if (u) $('#py-k', m).textContent = rp(Math.max(0, num(u.value) - gt)); };
        if (u) { u.addEventListener('input', kem); $$('[data-u]', m).forEach((c) => (c.onclick = () => { u.value = fmtNum(+c.dataset.u); kem(); })); setTimeout(() => u.focus(), 30); }
        const c = $('#py-c', m), s = $('#py-s', m);
        if (c) { c.addEventListener('input', () => { s.value = fmtNum(Math.max(0, gt - num(c.value))); }); s.addEventListener('input', () => { c.value = fmtNum(Math.max(0, gt - num(s.value))); }); }
        const prep = () => {
          S = newState('barang');
          S.cart = K.cart.map((i) => ({ ...i }));
          S.diskon = K.diskon;
          S.catatan = $('#py-n', m).value.trim();
          if (mode === 'cash') { S.kanalMasuk = 'cash'; S.bayar = u.value ? num(u.value) : gt; }
          else if (mode === 'qris') { S.kanalMasuk = $('#py-q', m).value; S.bayar = gt; }
          else { S.kanalMasuk = 'cash'; S.bayar = gt; S.split = { kanal: $('#py-q', m).value, amt: num(s.value) }; }
          const co = $('#py-co', m);
          if (co && co.checked) { S.customOn = true; S.cMode = 'laba'; S.cVal = num($('#py-cl', m).value); }
        };
        const co = $('#py-co', m);
        if (co) {
          prep(); const r0 = compute(outlet);
          $('#py-ci', m).textContent = `Sistem: modal ${rp(r0.modalSistem)} · laba ${rp(r0.labaSistem)}. Modal menyesuaikan otomatis.`;
          co.onchange = () => { $('#py-cw', m).classList.toggle('hidden', !co.checked); if (co.checked && !$('#py-cl', m).value) $('#py-cl', m).value = fmtNum(Math.max(0, r0.labaSistem)); };
        }
        $('#py-ok', m).onclick = async () => {
          prep();
          if (mode === 'cash' && S.bayar < gt) return toast('Uang diterima kurang', 'bad');
          if (mode === 'split' && (S.split.amt <= 0 || S.split.amt >= gt)) return toast('Split: isi bagian tunai dan QRIS (keduanya lebih dari 0)', 'bad');
          $('#py-ok', m).disabled = true;
          const t = await save(outlet, () => { K.cart = []; K.diskon = 0; close(); });
          if (!t && $('#py-ok', m)) $('#py-ok', m).disabled = false;
        };
      },
    });
  }

  /* =====================================================================
     BRILINK / BANK — kartu Transfer Uang, Tarik Tunai, Gesek EDC
     ===================================================================== */
  let B = null;
  const newB = (outlet) => ({
    outlet,
    tf: { nama: '', nomor: '', bank: 'BRI', dari: '', nominal: 0, admin: 0, adminM: false, bb: 0, bbM: false },
    tk: { nama: '', nomor: '', bank: 'BRI', ke: '', via: 'cash', nominal: 0, admin: 0, adminM: false, bb: 0, bbM: false, cash: 0, qris: 0, qk: 'qris' },
    gs: { nama: '', nomor: '', bank: 'BCA', ke: '', nominal: 0, admin: 0, adminM: false, bb: 0, bbM: false },
  });
  const quickOf = (outlet, menu) => {
    const seen = new Set(), out = [];
    DB.transaksi.filter((t) => t.outletId === outlet && t.menu === menu && t.status !== 'batal').sort((a, b) => b.waktu.localeCompare(a.waktu)).forEach((t) => { const k = t.nominal + '|' + t.admin; if (!seen.has(k) && out.length < 12) { seen.add(k); out.push({ n: t.nominal, a: t.admin }); } });
    if (out.length < 6) [50000, 100000, 200000, 500000, 1000000].forEach((n) => { const k = n + '|' + App.adminFee(n); if (!seen.has(k)) { seen.add(k); out.push({ n, a: App.adminFee(n) }); } });
    return out;
  };
  const inRp = (id, v, red) => `<div class="bk-in ${red ? 'red' : ''}"><span class="rp">Rp</span><input id="${id}" data-money inputmode="numeric" value="${v || ''}" placeholder="0"></div>`;
  const inTx = (id, v, ic, ph, mode = 'text') => `<div class="bk-in">${App.ic(ic, 16)}<input id="${id}" inputmode="${mode}" value="${esc(v || '')}" placeholder="${esc(ph)}"></div>`;
  /* nama pelanggan + saran dari menu Pelanggan */
  const inNama = (id, v) => `<div class="bk-nm">${inTx(id, v, 'user', 'Ketik nama pelanggan…')}<div class="suggest hidden" id="${id}-sug"></div></div>`;
  const inNomor = (id, v) => `<div class="bk-nm">${inTx(id, v, 'card', 'Ketik no. rekening / HP — data pelanggan muncul otomatis', 'numeric')}<div class="suggest hidden" id="${id}-sug"></div></div>`;
  const lbl = (t, extra = '', red) => `<div class="bk-lbl ${red ? 'red' : ''}"><span>${t}${extra ? ` <span class="opt">${extra}</span>` : ''}</span></div>`;

  /* ===== Pemilih bank / akun yang rapi (pengganti dropdown bawaan browser) =====
     <select> tetap ada (tersembunyi) sehingga semua logika lama tetap jalan; pilihan baru
     menyetel nilainya lalu memicu event 'change'. */
  const WARNA_BANK = [
    [/\bbca\b/, '#0060AF'], [/\bbri\b|brilink/, '#00529C'], [/mandiri/, '#003D79'], [/\bbni\b/, '#F15A23'], [/\bbsi\b|syariah/, '#00A39D'],
    [/\bbtn\b/, '#0B4EA2'], [/cimb/, '#7B1F24'], [/permata/, '#1C9B3B'], [/danamon/, '#F7901E'], [/allo/, '#2B2B8F'], [/seabank|sea bank/, '#FF6C00'],
    [/jago/, '#F5A623'], [/\bmega\b/, '#E2231A'], [/blu\b/, '#1AA3E8'], [/jenius|btpn/, '#00A0DF'], [/ocbc/, '#D7282F'], [/panin/, '#0F4C9A'],
    [/dana/, '#118EEA'], [/gopay|gojek/, '#00AED6'], [/\bovo\b/, '#4C3494'], [/shopee/, '#EE4D2D'], [/linkaja/, '#E82529'], [/qris/, '#C2185B'], [/edc/, '#475569'],
    [/digipos/, '#E60012'], [/kuota/, '#7C3AED'], [/propana/, '#0EA5E9'], [/sagara/, '#0D9488'], [/sinergi/, '#9333EA'], [/rita/, '#DB2777'],
  ];
  const warnaAkun = (nama, grup) => { const n = String(nama).toLowerCase(); const w = WARNA_BANK.find(([re]) => re.test(n)); if (w) return w[1]; const g = { bank: '#2563EB', ewallet: '#16A34A', server: '#EA8A0C' }[grup]; if (g) return g; let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 55% 42%)`; };
  /* lambang asli bank (hanya untuk rekening bank): diambil dari ikon situs resmi masing-masing bank.
     Bila gagal dimuat (offline), otomatis kembali ke kotak inisial berwarna. EDC & QRIS tetap inisial. */
  const DOMAIN_BANK = [
    [/\bbca\b/, 'bca.co.id'], [/\bbri\b/, 'bri.co.id'], [/mandiri/, 'bankmandiri.co.id'], [/\bbni\b/, 'bni.co.id'], [/\bbsi\b|syariah indonesia/, 'bankbsi.co.id'],
    [/\bbtn\b/, 'btn.co.id'], [/cimb/, 'cimb.com'], [/permata/, 'permatabank.com'], [/danamon/, 'danamon.co.id'], [/allo/, 'allobank.com'],
    [/seabank|sea bank/, 'seabank.co.id'], [/jago/, 'jago.com'], [/\bmega\b/, 'bankmega.com'], [/\bblu\b/, 'blubybcadigital.id'], [/jenius|btpn/, 'jenius.com'],
    [/ocbc/, 'ocbc.id'], [/panin/, 'panin.co.id'], [/\bbjb\b/, 'bankbjb.co.id'], [/muamalat/, 'bankmuamalat.co.id'], [/neo/, 'bankneocommerce.co.id'],
    [/raya/, 'bankraya.co.id'], [/\bdki\b/, 'bankdki.co.id'], [/maybank/, 'maybank.co.id'], [/uob/, 'uob.co.id'], [/krom/, 'krom.id'], [/superbank/, 'superbank.id'],
  ];
  /* QRIS Bank Mega memakai lambang aplikasi M-Smile (ikon resmi di Google Play) */
  const LOGO_MSMILE = 'https://play-lh.googleusercontent.com/8TyHFRYE-D6lg1nRSQt2sULHY2BHwYVwFGrU4SKtgiMkoInP6Y5jcx1uPa6FKtxaIDrrZXtXtNMiS19WCDxoTQ=s128';
  /* lambang e-wallet: ikon resmi aplikasinya di Google Play (cadangan: ikon situs resminya) */
  const PLAY = (k) => `https://play-lh.googleusercontent.com/${k}=s128`;
  const FAV = (d) => `https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://www.${d}`;
  const LOGO_EWALLET = [
    [/dana/, PLAY('3pjYaXJAV8Q05NwQbvsGCnkflnR8Sh_5xLoj92Uq5ptmnn2nbfp0WrCzKPPyI3eYpMz1f8mxd-RWm-1NrWzhPQ'), FAV('dana.id')],
    [/gopay|gojek/, PLAY('pcsb/AEecphZOZVlh3zwghq4A0ohluyrXCSZmepoVkOQZwUwKMVWJML0eO0inWkcdw6v4dDN_xMr9MNC-mNBLDmsu5DZGI4PbU3bRU0Lf'), FAV('gopay.co.id')],
    [/\bovo\b/, PLAY('0XYmd1gzDUNsADj-RjCeaUF_Zr1kvAhhE8k7cUoXd-5sFRzC9lYMcf6pPh5sEZJb12m_89ZZ-u0xnYbONAfA'), FAV('ovo.id')],
    [/shopee/, PLAY('pcsb/AEecphZ1SkuPWL2xdMiUlNU2b1CxVpb3KQJp8vVLFuu6h6YDbPsm_wchwu4tnOIuyaj_mSJhrtzmPulFi9ruPqnnjJnAdMmSawg'), FAV('shopeepay.co.id')],
    [/linkaja|link aja/, PLAY('JVSLi2Jl1coXG1lRELydI3RlALoqL9QrrHDy6-_0BoF-KTzpsTy4r6P8206iDkn2S5tqEKBstY8zUYHbAlYmJg'), FAV('linkaja.id')],
  ];
  const logoEwallet = (nama) => { const n = String(nama).toLowerCase(); const x = LOGO_EWALLET.find(([re]) => re.test(n)); return x ? [x[1], x[2]] : ['']; };
  /* lambang server pulsa: ikon aplikasi masing-masing di Google Play */
  const LOGO_SERVER = [
    [/digipos/, PLAY('Mcw-8mdZ6hVUYSSzXHiQVTN5FYqHmL96n0_onp1YSpNtI4Swtn7DZQFgy3Qh6UAcMEnRXH-eO8VmOkBDdYOuFA')], /* DigiPOS Aja! (Telkomsel) */
    [/order ?kuota/, PLAY('I4MeSoQHn2iEaP4SMMIFRM6niTU4vIy2iBCWUmrSvp1o6riglTNlczhPs3cI0uSsXGyZ74uUjrr_EqQ-9rffGQ')], /* Orderkuota */
    [/propana/, PLAY('vncH0W1YeWvBWMVp4V7my2o_kpDd9L64QjyVDP8AZA80Jjsoy9E-xFqSVwV63hze1kKVulr7vPEO7KKuHXmw')], /* Propana */
    [/\brita\b/, PLAY('7vdwgFvxT89ccr4H-4aqHhBSuC5LJlCY3pk-9NuMQva3O4NwjmhDCcgLYwK3Bf0_ZCPUEZx1RwWM8SgormFjXw')], /* RITA: Retailer Tri */
    [/sagara/, PLAY('99nAf_wBXXQpA5VwrRjzRgCdk8jOADqPc0BiU97mxrEEywDchu1rWndaQVuM0Uo0-Fhp0wliuOfBm7rGct-fRA')], /* Sagara Mobile */
    [/sinergi/, 'assets/logo-sinergi.png'], /* Sinergi: ikon aplikasi dari foto HP toko */
  ];
  const logoServer = (nama) => { const n = String(nama).toLowerCase(); const x = LOGO_SERVER.find(([re]) => re.test(n)); return x ? [x[1], ''] : ['']; };
  const logoBank = (nama) => { const n = String(nama).toLowerCase(); if (/qris|m-?smile/.test(n) && /mega|m-?smile/.test(n)) return LOGO_MSMILE; if (/^\s*(edc|qris)\b/.test(n)) return ''; const d = DOMAIN_BANK.find(([re]) => re.test(n)); return d ? `https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&size=128&url=https://www.${d[1]}` : ''; };
  const inisial = (nama) => { const w = String(nama).replace(/[()]/g, ' ').trim().split(/\s+/).filter(Boolean); if (!w.length) return '?'; if (w[0].length <= 4 && /^[A-Z0-9]+$/.test(w[0])) return w[0]; return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase(); };
  const grupDari = (label) => { const l = String(label || '').toLowerCase(); return /e-?wallet|📱/.test(l) ? 'ewallet' : /server|🖧/.test(l) ? 'server' : /bank|🏦/.test(l) ? 'bank' : ''; };
  const GRUP_IC = { bank: 'bank', ewallet: 'wallet', server: 'server' };
  App.pilihAkun = (sel) => {
    if (!sel || sel.dataset.pk) return;
    sel.dataset.pk = '1';
    const wrap = sel.closest('.bk-in') || sel.parentElement;
    wrap.classList.add('pk-host');
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'pk-btn';
    wrap.appendChild(btn);
    const items = () => {
      const out = [];
      [...sel.children].forEach((ch) => {
        const ops = ch.tagName === 'OPTGROUP' ? [...ch.children] : [ch];
        const label = ch.tagName === 'OPTGROUP' ? ch.label.replace(/^[^\p{L}\p{N}]+/u, '').trim() : '';
        ops.forEach((o) => { if (!o.value && !o.textContent.trim()) return; if (!o.value && /pilih/i.test(o.textContent)) return; const [nama, saldo] = o.textContent.split(' · '); out.push({ v: o.value || o.textContent, nama: nama.trim(), saldo: (saldo || '').trim(), grup: label, g: grupDari(ch.label || '') }); });
      });
      return out;
    };
    const ava = (it, big) => {
      const c = warnaAkun(it.nama, it.g), ini = esc(inisial(it.nama));
      /* grup tanpa jenis (mis. "Akun di Aset Digital" di Bank tujuan): cari jenis akunnya dari nama */
      let g = it.g;
      if (!g) { const k = App.kanalAktif().find((x) => String(x.nama).trim().toLowerCase() === it.nama.trim().toLowerCase()); g = k ? App.grupKanal(k) : ''; }
      const [url, alt] = g === 'bank' ? [logoBank(it.nama), ''] : g === 'ewallet' ? logoEwallet(it.nama) : g === 'server' ? logoServer(it.nama) : [''];
      /* gagal / ikon kosong → coba sumber cadangan (data-alt), lalu kembali ke kotak inisial */
      const gagal = "if(this.dataset.alt){this.src=this.dataset.alt;this.dataset.alt=''}else this.parentNode.classList.add('gagal')";
      return url
        ? `<span class="pk-ava logo ${big ? 'big' : ''}" style="--c:${c}"><img src="${url}" data-alt="${alt || ''}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="${gagal}" onload="if(this.naturalWidth<=16){${gagal}}"><em>${ini}</em></span>`
        : `<span class="pk-ava ${big ? 'big' : ''}" style="--c:${c}">${ini}</span>`;
    };
    const paint = () => {
      const it = items().find((x) => x.v === sel.value);
      btn.innerHTML = it
        ? `${ava(it, true)}<span class="pk-tx"><b>${esc(it.nama)}</b><span>${it.saldo ? `Saldo <i>${esc(it.saldo)}</i>` : esc(it.grup || 'Ketuk untuk ganti')}</span></span><span class="pk-chev">${App.ic('chevd', 16)}</span>`
        : `<span class="pk-ava big kosong">${App.ic('bank', 18)}</span><span class="pk-tx"><b class="muted">Pilih akun…</b><span>Ketuk untuk memilih</span></span><span class="pk-chev">${App.ic('chevd', 16)}</span>`;
    };
    paint();
    sel.addEventListener('change', paint);
    let pop = null;
    const tutup = () => { if (!pop) return; window.removeEventListener('scroll', pop._atur, true); window.removeEventListener('resize', pop._atur); pop.remove(); pop = null; wrap.classList.remove('open'); document.removeEventListener('mousedown', luar, true); document.removeEventListener('keydown', esc_); };
    const luar = (e) => { if (pop && !pop.contains(e.target) && !btn.contains(e.target)) tutup(); };
    const esc_ = (e) => { if (e.key === 'Escape') tutup(); };
    const buka = () => {
      if (pop) return tutup();
      const ls = items();
      const banyak = ls.length > 8;
      pop = document.createElement('div');
      pop.className = 'pk-pop';
      pop.innerHTML = `${banyak ? `<div class="pk-q">${App.ic('search', 15)}<input placeholder="Cari bank / akun…" autocomplete="off"></div>` : ''}<div class="pk-list"></div>`;
      document.body.appendChild(pop); wrap.classList.add('open');
      const atur = () => { if (!pop) return; const r = btn.getBoundingClientRect(); const w = Math.max(r.width, Math.min(560, innerWidth - 16)); const left = Math.max(8, Math.min(r.left, innerWidth - w - 8)); const bawah = innerHeight - r.bottom - 12, atas = r.top - 12; const keAtas = bawah < 300 && atas > bawah; const maxH = Math.max(200, Math.min(440, keAtas ? atas : bawah)); Object.assign(pop.style, { left: left + 'px', width: w + 'px', top: keAtas ? '' : r.bottom + 8 + 'px', bottom: keAtas ? innerHeight - r.top + 8 + 'px' : '' }); $('.pk-list', pop).style.maxHeight = maxH - (banyak ? 60 : 20) + 'px'; };
      pop._atur = atur;
      const list = $('.pk-list', pop);
      const draw = (q = '') => {
        const ql = q.trim().toLowerCase();
        const f = ls.filter((x) => !ql || x.nama.toLowerCase().includes(ql));
        const grups = [...new Set(f.map((x) => x.grup))];
        list.innerHTML = grups.map((g) => { const isi = f.filter((x) => x.grup === g); const gg = isi[0].g; return `${g ? `<div class="pk-gh">${gg ? App.ic(GRUP_IC[gg], 13) : ''}<span>${esc(g)}</span><i>${isi.length}</i></div>` : ''}<div class="pk-grid">${isi.map((x) => `<button type="button" class="pk-it ${x.v === sel.value ? 'on' : ''}" data-v="${esc(x.v)}">${ava(x)}<span class="pk-tx"><b>${esc(x.nama)}</b>${x.saldo ? `<span>${esc(x.saldo)}</span>` : ''}</span>${x.v === sel.value ? `<span class="pk-ok">${App.ic('check', 13)}</span>` : ''}</button>`).join('')}</div>`; }).join('') || '<div class="pk-empty">Tidak ditemukan</div>';
        $$('.pk-it', list).forEach((b) => (b.onclick = () => { sel.value = b.dataset.v; sel.dispatchEvent(new Event('change', { bubbles: true })); tutup(); }));
      };
      draw(); atur();
      window.addEventListener('scroll', atur, true); window.addEventListener('resize', atur);
      const qi = $('.pk-q input', pop);
      if (qi) { qi.oninput = () => draw(qi.value); setTimeout(() => qi.focus(), 20); qi.onkeydown = (e) => { if (e.key === 'Enter') { const f = $('.pk-it', list); if (f) f.click(); } }; }
      const on1 = $('.pk-it.on', list); if (on1) on1.scrollIntoView({ block: 'nearest' });
      setTimeout(() => { document.addEventListener('mousedown', luar, true); document.addEventListener('keydown', esc_); }, 0);
    };
    btn.onclick = buka;
  };

  App.views.bank = (el) => {
    const outlet = curOutlet();
    if (!outlet) return needOutlet(el, 'BRILink / Bank');
    if (!B || B.outlet !== outlet) B = newB(outlet);
    SAL = App.saldoNow(outlet).saldo;
    const { tf, tk, gs } = B;
    const banks = [...bankKanal(), ...ewKanal()];
    if (!tf.dari) tf.dari = (bankKanal()[0] || {}).id || '';
    if (!tk.ke) tk.ke = (bankKanal()[0] || {}).id || '';
    const edcs = App.kanalAktif().filter((k) => ['edc', 'bank', 'qris'].includes(k.tipe));
    if (!gs.ke) gs.ke = (App.kanalAktif().find((k) => k.tipe === 'edc') || edcs[0] || {}).id || '';
    const totBank = sum(bankKanal(), (k) => SAL[k.id] || 0);
    const fee = (o, menu) => { if (!o.adminM) o.admin = o.nominal ? App.adminFee(o.nominal) : 0; if (!o.bbM) o.bb = menu === 'tarik' ? 0 : +((menu === 'transfer' ? App.kanal(tf.dari).biayaTf : App.kanal(gs.ke).biayaMasuk) || 0); }; /* tarik tunai: admin bank diisi manual */
    fee(tf, 'transfer'); fee(tk, 'tarik'); fee(gs, 'gestun');
    const VIA4 = [['cash', 'cash', 'Tunai', 'Terima receh'], ['lebihan', 'arrowur', 'TF Lebihan', 'Masuk bank'], ['potong', 'split', 'Ptg Dalam', 'Laci irit'], ['split', 'qr', 'Split', 'Tunai + QRIS']];
    el.innerHTML = `${shiftAlert(outlet)}
      <div class="bk-head"><span class="ph-ic">${App.ic('swap', 26)}</span><h1>Transfer &amp; Tarik Tunai</h1><div class="bk-tot"><span>Total saldo bank</span><b>${rp(totBank).replace('Rp', 'Rp ')}</b></div></div>
      <section class="bk-card" id="bk-tf">
        <div class="bk-l"><div class="bk-t"><span class="ti">${App.ic('send', 19)}</span><div><b>Transfer Uang</b><span>Kirim saldo ke rekening tujuan</span></div></div>
          <div>${lbl('Bank tujuan')}<div class="bk-in">${App.ic('bank', 16)}<select id="tf-bank">${tujuanOpts(tf.bank)}</select></div></div>
          <div>${lbl('Atas nama (A/N)', '(opsional)')}${inNama('tf-nama', tf.nama)}</div>
          <div>${lbl('No. rekening tujuan')}${inNomor('tf-nomor', tf.nomor)}</div>
          <div class="bk-est"><div><span>Estimasi terima (cash)</span><b id="tf-est">${rp(tf.nominal + tf.admin)}</b></div>${App.ic('cash', 20)}</div></div>
        <div class="bk-r"><div>${lbl('Nominal cepat')}<div class="bk-quick">${quickOf(outlet, 'transfer').map((q) => `<button type="button" class="bk-q" data-q="tf" data-n="${q.n}" data-a="${q.a}"><b>${fmtNum(q.n)}</b><span>+ ${fmtNum(q.a)}</span></button>`).join('')}</div></div>
          <div>${lbl('Sumber dana (akun Aset Digital)')}<div class="bk-in">${App.ic('wallet', 16)}<select id="tf-dari">${asetOpts(tf.dari, '-- Pilih akun --')}</select></div></div>
          <div class="bk-2"><div>${lbl('Nominal transfer')}${inRp('tf-n', tf.nominal)}</div><div>${lbl('Admin bank (potongan)', '', true)}${inRp('tf-bb', tf.bb, true)}<div class="bk-note">*Saldo terpotong: nominal + ini</div></div></div>
          <div>${lbl('Biaya admin (tagih ke user)')}${inRp('tf-a', tf.admin)}</div>
          <div class="bk-act"><button class="btn primary" id="tf-go" data-enter>${App.ic('send', 16)} Proses transfer (cash)</button><button class="btn c-purple" id="tf-split">${App.ic('split', 16)} Split / QRIS</button></div></div>
      </section>
      <section class="bk-card" id="bk-tk">
        <div class="bk-l"><div class="bk-t tarik"><span class="ti">${App.ic('download', 19)}</span><div><b>Tarik Tunai</b><span>Gesek EDC / tarik dari pelanggan</span></div></div>
          <div>${lbl('Bank penarik')}<div class="bk-in">${App.ic('bank', 16)}<select id="tk-bank">${tujuanOpts(tk.bank)}</select></div></div>
          <div>${lbl('Atas nama (A/N)', '(opsional)')}${inNama('tk-nama', tk.nama)}</div>
          <div>${lbl('No. rekening penarik', '(opsional)')}${inNomor('tk-nomor', tk.nomor)}</div>
          <div class="bk-est"><div><span>Uang diserahkan ke pelanggan</span><b id="tk-est"></b></div>${App.ic('cash', 20)}</div>
          <div class="small muted" id="tk-info"></div></div>
        <div class="bk-r"><div>${lbl('Nominal cepat')}<div class="bk-quick">${quickOf(outlet, 'tarik').map((q) => `<button type="button" class="bk-q" data-q="tk" data-n="${q.n}" data-a="${q.a}"><b>${fmtNum(q.n)}</b><span>+ ${fmtNum(q.a)}</span></button>`).join('')}</div></div>
          <div>${lbl('Masuk ke bank mana (tujuan)?')}<div class="bk-in">${App.ic('bank', 16)}<select id="tk-ke">${asetOpts(tk.ke, '-- Pilih akun --')}</select></div></div>
          <div>${lbl('Cara pelanggan bayar jasa')}<div class="bk-via">${VIA4.map(([v, ic, n, d]) => `<button type="button" class="${tk.via === v ? 'on' : ''}" data-via="${v}"><b>${App.ic(ic, 14)} ${n}</b><span>${d}</span></button>`).join('')}</div></div>
          <div class="bk-2"><div>${lbl('Nominal ditarik')}${inRp('tk-n', tk.nominal)}</div><div>${lbl('Admin bank (potongan luar)', '', true)}${inRp('tk-bb', tk.bb, true)}</div></div>
          <div>${lbl('Biaya admin (jasa)')}${inRp('tk-a', tk.admin)}</div>
          ${tk.via === 'split' ? `<div class="bk-2"><div>${lbl('Jasa dibayar tunai')}${inRp('tk-c', tk.cash)}</div><div>${lbl('Jasa via QRIS')}${inRp('tk-s', tk.qris)}</div></div><div>${lbl('QRIS masuk ke')}<div class="bk-in">${App.ic('qr', 16)}<select id="tk-qk">${optK(qrisKanal(), tk.qk)}</select></div></div>` : ''}
          <div class="bk-act" style="grid-template-columns:1fr"><button class="btn primary" id="tk-go" data-enter>${App.ic('download', 16)} Proses tarik tunai</button></div></div>
      </section>
      <section class="bk-card" id="bk-gs">
        <div class="bk-l"><div class="bk-t gesek"><span class="ti">${App.ic('card', 19)}</span><div><b>Gesek Tunai (EDC)</b><span>Gesek kartu, uang tunai diserahkan</span></div></div>
          <div>${lbl('Bank kartu')}<div class="bk-in">${App.ic('bank', 16)}<select id="gs-bank">${tujuanOpts(gs.bank)}</select></div></div>
          <div>${lbl('Atas nama (A/N)', '(opsional)')}${inNama('gs-nama', gs.nama)}</div>
          <div>${lbl('No. kartu / rekening', '(opsional)')}${inNomor('gs-nomor', gs.nomor)}</div>
          <div class="bk-est"><div><span>Uang diterima pelanggan</span><b id="gs-est">${rp(Math.max(0, gs.nominal - gs.admin))}</b></div>${App.ic('cash', 20)}</div></div>
        <div class="bk-r"><div>${lbl('Mesin EDC / masuk ke')}<div class="bk-in">${App.ic('card', 16)}<select id="gs-ke">${asetOpts(gs.ke, '-- Pilih akun --')}</select></div></div>
          <div class="bk-2"><div>${lbl('Nominal gesek')}${inRp('gs-n', gs.nominal)}</div><div>${lbl('Potongan EDC', '', true)}${inRp('gs-bb', gs.bb, true)}</div></div>
          <div>${lbl('Biaya admin (jasa)')}${inRp('gs-a', gs.admin)}</div>
          <div class="bk-act" style="grid-template-columns:1fr"><button class="btn c-purple" id="gs-go">${App.ic('card', 16)} Proses gesek tunai</button></div></div>
      </section>
      <div class="card" style="max-width:1160px;margin:0 auto"><div class="card-head"><div class="ch-t"><span class="ch-ic">${App.ic('history', 17)}</span><div><b class="ch-tt">Transaksi bank hari ini</b></div></div><a href="#riwayat" class="btn sm">Riwayat lengkap</a></div><div id="pos-today"></div></div>`;
    App.moneyInputs(el);
    renderToday(outlet, (t) => menuById(t.menu).kat === 'admin');
    if (blocked(outlet)) { $$('.bk-card button.btn', el).forEach((b) => (b.disabled = true)); return; }
    const on = (id, ev, fn) => { const x = $('#' + id, el); if (x) x.addEventListener(ev, fn); };
    const setV = (id, v) => { const x = $('#' + id, el); if (x && document.activeElement !== x) x.value = v ? fmtNum(v) : ''; };
    const upd = () => {
      fee(tf, 'transfer'); fee(tk, 'tarik'); fee(gs, 'gestun');
      setV('tf-a', tf.admin); setV('tf-bb', tf.bb); setV('tk-a', tk.admin); setV('tk-bb', tk.bb); setV('gs-a', gs.admin); setV('gs-bb', gs.bb);
      if (tk.via === 'split') { tk.cash = Math.min(tk.cash, tk.admin); tk.qris = tk.admin - tk.cash; setV('tk-c', tk.cash); setV('tk-s', tk.qris); }
      $('#tf-est', el).textContent = rp(tf.nominal + tf.admin);
      $('#tk-est', el).textContent = rp(tk.via === 'potong' ? tk.nominal - tk.admin : tk.nominal);
      $('#tk-info', el).textContent = tk.via === 'lebihan' ? `Pelanggan transfer ${rp(tk.nominal + tk.admin)} (nominal + jasa) ke rekening toko.` : tk.via === 'potong' ? `Jasa ${rp(tk.admin)} dipotong dari uang yang diserahkan.` : tk.via === 'split' ? `Jasa dibayar tunai ${rp(tk.cash)} + QRIS ${rp(tk.qris)}.` : `Jasa ${rp(tk.admin)} dibayar tunai oleh pelanggan.`;
      $('#gs-est', el).textContent = rp(Math.max(0, gs.nominal - gs.admin));
    };
    const money = (id, o, k, flag) => on(id, 'input', (e) => { o[k] = num(e.target.value); if (flag) o[flag] = true; upd(); });
    money('tf-n', tf, 'nominal'); money('tf-a', tf, 'admin', 'adminM'); money('tf-bb', tf, 'bb', 'bbM');
    money('tk-n', tk, 'nominal'); money('tk-a', tk, 'admin', 'adminM'); money('tk-bb', tk, 'bb', 'bbM');
    money('gs-n', gs, 'nominal'); money('gs-a', gs, 'admin', 'adminM'); money('gs-bb', gs, 'bb', 'bbM');
    on('tk-c', 'input', (e) => { tk.cash = Math.min(num(e.target.value), tk.admin); tk.qris = tk.admin - tk.cash; setV('tk-s', tk.qris); upd(); });
    on('tk-s', 'input', (e) => { tk.qris = Math.min(num(e.target.value), tk.admin); tk.cash = tk.admin - tk.qris; setV('tk-c', tk.cash); upd(); });
    on('tk-qk', 'change', (e) => (tk.qk = e.target.value));
    [['tf-nama', tf, 'nama'], ['tf-nomor', tf, 'nomor'], ['tk-nama', tk, 'nama'], ['tk-nomor', tk, 'nomor'], ['gs-nama', gs, 'nama'], ['gs-nomor', gs, 'nomor']].forEach(([id, o, k]) => on(id, 'input', (e) => (o[k] = k === 'nama' ? e.target.value.toUpperCase() : e.target.value.trim())));
    on('tf-bank', 'change', (e) => (tf.bank = e.target.value));
    on('tk-bank', 'change', (e) => (tk.bank = e.target.value));
    on('gs-bank', 'change', (e) => (gs.bank = e.target.value));
    /* ketik NAMA atau NOMOR (rekening / HP) → saran dari menu Pelanggan, pilih untuk isi otomatis */
    const full = App.can('pelanggan.full');
    const digit = (s) => String(s || '').replace(/\D/g, '');
    [['tf', tf], ['tk', tk], ['gs', gs]].flatMap(([p, o]) => [[p, o, 'nama'], [p, o, 'nomor']]).forEach(([p, o, fld]) => {
      const inp = $('#' + p + '-' + fld, el), sug = $('#' + p + '-' + fld + '-sug', el);
      if (!inp || !sug) return;
      let hasil = [];
      const tutup = () => sug.classList.add('hidden');
      const cari = () => {
        const q = inp.value.trim().toLowerCase(), qd = digit(q);
        if (fld === 'nama' ? q.length < 2 : qd.length < 3) { hasil = []; return tutup(); }
        hasil = [];
        DB.pelanggan.forEach((pl) => {
          const hpCocok = qd.length >= 3 && digit(pl.hp).includes(qd);
          const cocokNama = fld === 'nama' && pl.nama.toLowerCase().includes(q);
          const akun = (pl.akun || []).filter((a) => cocokNama || hpCocok || (qd.length >= 3 && digit(a.nomor).includes(qd)) || (fld === 'nama' && (a.atasNama || '').toLowerCase().includes(q)));
          if (akun.length) akun.forEach((a) => hasil.push({ pl, a, awal: !!qd && digit(a.nomor).startsWith(qd) }));
          else if (cocokNama || hpCocok) hasil.push({ pl, a: null });
        });
        hasil.sort((x, y) => (y.awal ? 1 : 0) - (x.awal ? 1 : 0) || (y.pl.langganan ? 1 : 0) - (x.pl.langganan ? 1 : 0)); hasil = hasil.slice(0, 8);
        if (!hasil.length) return tutup();
        sug.innerHTML = hasil.map((r, i) => `<div data-si="${i}"><b>${esc(r.a && r.a.atasNama ? r.a.atasNama : r.pl.nama)}</b>${r.pl.langganan ? ' <span class="badge pri" style="font-size:9px">Langganan</span>' : ''}<div class="small muted">${r.a ? `${esc(r.a.penyedia || '-')} · ${esc(full || fld === 'nomor' ? r.a.nomor : maskNo(r.a.nomor))}` : 'belum ada rekening tersimpan'}${r.pl.hp ? ' · HP ' + esc(r.pl.hp) : ''}</div></div>`).join('');
        sug.classList.remove('hidden');
        $$('[data-si]', sug).forEach((d) => (d.onmousedown = (e) => {
          e.preventDefault();
          const r = hasil[+d.dataset.si];
          o.nama = (r.a && r.a.atasNama ? r.a.atasNama : r.pl.nama).toUpperCase(); const nm = $('#' + p + '-nama', el); if (nm) nm.value = o.nama;
          if (r.a) {
            o.nomor = r.a.nomor; const n = $('#' + p + '-nomor', el); if (n) n.value = r.a.nomor;
            const s = $('#' + p + '-bank', el);
            if (s && r.a.penyedia && [...s.options].some((x) => x.value === r.a.penyedia)) { o.bank = r.a.penyedia; s.value = r.a.penyedia; }
          }
          tutup(); toast('Data pelanggan diisi: ' + o.nama, 'good');
        }));
      };
      inp.addEventListener('input', cari);
      inp.addEventListener('focus', cari);
      inp.addEventListener('blur', () => setTimeout(tutup, 150));
      inp.setAttribute('autocomplete', 'off');
    });
    /* nomor rekening yang sudah pernah dipakai: isi otomatis nama & bank dari data pelanggan */
    [['tf', tf], ['tk', tk], ['gs', gs]].forEach(([p, o]) => on(p + '-nomor', 'change', () => { const a = App.cariRekening(o.nomor); if (!a) return; if (!o.nama) { o.nama = (a.akun.atasNama || a.p.nama || '').toUpperCase(); const n = $('#' + p + '-nama', el); if (n) n.value = o.nama; } if (a.akun.penyedia) { o.bank = a.akun.penyedia; const s = $('#' + p + '-bank', el); if (s) s.value = o.bank; } toast('Pelanggan langganan: ' + (a.p.nama || a.akun.atasNama), 'good'); }));
    on('tf-dari', 'change', (e) => { tf.dari = e.target.value; tf.bbM = false; upd(); });
    on('tk-ke', 'change', (e) => { tk.ke = e.target.value; tk.bbM = false; upd(); });
    on('gs-ke', 'change', (e) => { gs.ke = e.target.value; gs.bbM = false; upd(); });
    $$('[data-q]', el).forEach((b) => (b.onclick = () => { const o = b.dataset.q === 'tf' ? tf : tk; o.nominal = +b.dataset.n; o.admin = +b.dataset.a; o.adminM = true; setV(b.dataset.q + '-n', o.nominal); setV(b.dataset.q + '-a', o.admin); upd(); }));
    $$('[data-via]', el).forEach((b) => (b.onclick = () => { tk.via = b.dataset.via; if (tk.via === 'split') { tk.cash = 0; tk.qris = tk.admin; } App.views.bank(el); }));
    upd();
    ['tf-bank', 'tk-bank', 'gs-bank', 'tf-dari', 'tk-ke', 'gs-ke', 'tk-qk'].forEach((id) => { const s = $('#' + id, el); if (s) App.pilihAkun(s); });
    const done = (key) => () => { B[key] = newB(outlet)[key]; };
    const tfSave = (split) => {
      S = newState('transfer');
      Object.assign(S, { nominal: tf.nominal, admin: tf.admin, biayaBank: tf.bb, kanalMasuk: 'cash', kanalKeluar: tf.dari, tujuan: { penyedia: tf.bank, nomor: tf.nomor, atasNama: tf.nama } });
      if (split) Object.assign(S, { adminVia: 'split', adminCash: split.cash, adminQris: split.qris, adminQrisKanal: split.kanal });
      return save(outlet, done('tf'));
    };
    on('tf-go', 'click', () => { if (!tf.dari) return toast('Pilih sumber dana (bank kita)', 'bad'); tfSave(null); });
    on('tf-split', 'click', () => {
      if (!tf.dari) return toast('Pilih sumber dana (bank kita)', 'bad');
      if (!tf.admin) return toast('Isi biaya admin dulu', 'bad');
      App.modal('Split bayar admin transfer', `<p class="small muted" style="margin-top:0">Nominal ${rp(tf.nominal)} dibayar tunai. Biaya admin ${rp(tf.admin)} dibagi tunai + QRIS.</p><div class="grid g2"><label class="f">Admin tunai<input id="sx-c" data-money value="0"></label><label class="f">Admin via QRIS<input id="sx-s" data-money value="${fmtNum(tf.admin)}"></label><label class="f" style="grid-column:1/-1">QRIS masuk ke<select id="sx-k">${optK(qrisKanal(), 'qris')}</select></label></div>`, {
        foot: '<button class="btn primary" id="sx-ok">Proses transfer</button>',
        onMount: (m, close) => {
          App.moneyInputs(m);
          $('#sx-c', m).addEventListener('input', (e) => ($('#sx-s', m).value = fmtNum(Math.max(0, tf.admin - num(e.target.value)))));
          $('#sx-s', m).addEventListener('input', (e) => ($('#sx-c', m).value = fmtNum(Math.max(0, tf.admin - num(e.target.value)))));
          $('#sx-ok', m).onclick = () => { const cash = num($('#sx-c', m).value), qris = num($('#sx-s', m).value); if (cash + qris !== tf.admin) return toast('Tunai + QRIS harus sama dengan biaya admin', 'bad'); close(); tfSave({ cash, qris, kanal: $('#sx-k', m).value }); };
        },
      });
    });
    on('tk-go', 'click', () => {
      if (!tk.ke) return toast('Pilih rekening tujuan dana masuk', 'bad');
      S = newState('tarik');
      Object.assign(S, { nominal: tk.nominal, admin: tk.admin, biayaBank: tk.bb, kanalMasuk: tk.ke, kanalKeluar: 'cash', adminVia: tk.via, adminCash: tk.cash, adminQris: tk.qris, adminQrisKanal: tk.qk, tujuan: { penyedia: tk.bank, nomor: tk.nomor, atasNama: tk.nama } });
      save(outlet, done('tk'));
    });
    on('gs-go', 'click', () => {
      if (!gs.ke) return toast('Pilih mesin EDC / rekening masuk', 'bad');
      S = newState('gestun');
      Object.assign(S, { nominal: gs.nominal, admin: gs.admin, biayaBank: gs.bb, kanalMasuk: gs.ke, kanalKeluar: 'cash', tujuan: { penyedia: gs.bank, nomor: gs.nomor, atasNama: gs.nama } });
      save(outlet, done('gs'));
    });
  };


  /* ---------- pencarian pelanggan ---------- */
  const plgSearchHTML = () => {
    const p = S.pelangganId ? DB.pelanggan.find((x) => x.id === S.pelangganId) : null;
    return `<label class="f" style="position:relative">Pelanggan (opsional) — ketik nama / no HP
      <input id="plg-q" placeholder="Cari pelanggan tersimpan…" value="${p ? esc(p.nama) : ''}" autocomplete="off">
      <div class="suggest hidden" id="plg-sug"></div></label>`;
  };
  const bindPlgSearch = (root, onPick) => {
    const q = $('#plg-q', root), sug = $('#plg-sug', root);
    if (!q) return;
    const full = App.can('pelanggan.full');
    q.addEventListener('input', () => {
      const s = q.value.trim().toLowerCase();
      if (!s) { sug.classList.add('hidden'); S.pelangganId = null; return; }
      const res = [];
      DB.pelanggan.forEach((p) => {
        const hit = p.nama.toLowerCase().includes(s) || (p.hp || '').includes(s) || p.akun.some((a) => a.nomor.includes(s));
        if (!hit) return;
        res.push({ p, a: null });
        p.akun.forEach((a) => res.push({ p, a }));
      });
      sug.innerHTML = res.slice(0, 20).map((r, i) => `<div data-i="${i}">${r.a ? `↳ ${esc(r.a.penyedia)} · ${esc(full ? r.a.nomor : maskNo(r.a.nomor))} · ${esc(r.a.atasNama)}` : `<b>${esc(r.p.nama)}</b> <span class="muted small">${esc(r.p.hp || '')}</span>`}</div>`).join('') || '<div class="muted">Tidak ditemukan</div>';
      sug.classList.remove('hidden');
      $$('div[data-i]', sug).forEach((d) => (d.onclick = () => { const r = res[+d.dataset.i]; S.pelangganId = r.p.id; q.value = r.p.nama; sug.classList.add('hidden'); onPick && onPick(r.p, r.a); }));
    });
    q.addEventListener('blur', () => setTimeout(() => sug.classList.add('hidden'), 200));
  };

  /* nama cara bayar admin (riwayat & struk) */
  const VIA = { cash: ['💵', 'Tunai'], lebihan: ['↗️', 'TF Lebihan'], potong: ['✂️', 'Potong Dalam'], split: ['🔀', 'Split Bill'] };

  /* ---------- form service ---------- */
  function renderForm(outlet) {
    const f = $('#pos-form');
    SAL = App.saldoNow(outlet).saldo;
    const tek = DB.users.filter((x) => x.aktif && x.outletId === outlet && x.role !== 'owner');
    if (!S.service.teknisi) S.service.teknisi = (tek.find((x) => x.jabatan === 'Service') || tek[0] || {}).id;
    const parts = DB.barang.filter((b) => b.sparepart && App.diOutlet(b, outlet));
    f.innerHTML = `<div class="grid g2">${plgSearchHTML()}<label class="f">No. HP konsumen<input id="sv-hp" inputmode="tel" value="${esc(S.hp || '')}"></label>
        <label class="f">Nama konsumen<input id="sv-nama" value="${esc(S.service.nama || '')}"></label>
        <label class="f">Perangkat (merk & tipe)<input id="sv-perangkat" value="${esc(S.service.perangkat || '')}"></label>
        <label class="f">IMEI / SN<input id="sv-imei" value="${esc(S.service.imei || '')}"></label>
        <label class="f">Keluhan<input id="sv-keluhan" value="${esc(S.service.keluhan || '')}"></label>
        <label class="f">Tindakan<input id="sv-tindakan" value="${esc(S.service.tindakan || '')}"></label>
        <label class="f">Garansi<select id="sv-garansi">${opt(['Tanpa garansi', '3 hari', '7 hari', '14 hari', '30 hari'], S.service.garansi)}</select></label>
        <label class="f">Teknisi<select id="sv-teknisi">${opt(tek, S.service.teknisi)}</select></label>
        <label class="f">Biaya service (total ke konsumen)<input class="big" id="i-nominal" data-money value="${S.nominal || ''}"></label>
      </div>
      <h3 style="margin-top:14px">Sparepart dipakai (mengurangi stok & jadi modal)</h3>
      <div class="row"><select id="sv-part">${opt(parts.map((b) => ({ id: b.id, nama: `${b.nama} (stok ${b.stok[outlet] || 0}) · modal ${fmtNum(App.hargaAktif(b, outlet).modal)}` })), '', '— pilih sparepart —')}</select><button class="btn sm" id="sv-add">Tambah</button></div>
      <div id="b-cart" style="margin-top:8px"></div>
      <label class="f" style="margin-top:10px">Uang masuk ke<select id="k-in">${optK(masukKanal(), S.kanalMasuk)}</select></label>
      <label class="f" style="margin-top:12px">Catatan (opsional)<input id="i-cat" value="${esc(S.catatan)}"></label>`;
    App.moneyInputs(f);
    bindForm(f, outlet);
    renderSum(outlet);
  }

  /* jumlah qty barang di keranjang (gabungan baris dengan barang sama) */
  const qtyInCart = (id, except) => sum(S.cart.filter((c, i) => c.barangId === id && i !== except), (c) => c.qty);

  function bindForm(f, outlet) {
    const on = (id, ev, fn) => { const x = $('#' + id, f); if (x) x.addEventListener(ev, fn); };
    const reSum = () => renderSum(outlet);
    on('i-nominal', 'input', (e) => { S.nominal = num(e.target.value); reSum(); });
    on('k-in', 'change', (e) => { S.kanalMasuk = e.target.value; reSum(); });
    on('i-cat', 'input', (e) => (S.catatan = e.target.value));
    bindPlgSearch(f, (p) => { if (p.hp) S.hp = p.hp; S.service.nama = p.nama; renderForm(outlet); });
    ['nama', 'perangkat', 'imei', 'keluhan', 'tindakan'].forEach((k) => on('sv-' + k, 'input', (e) => (S.service[k] = e.target.value)));
    on('sv-garansi', 'change', (e) => (S.service.garansi = e.target.value));
    on('sv-teknisi', 'change', (e) => (S.service.teknisi = e.target.value));
    on('sv-hp', 'input', (e) => (S.hp = e.target.value));
    on('sv-add', 'click', () => { const id = $('#sv-part', f).value; if (!id) return; const b = barangOf(id); const c = S.cart.find((x) => x.barangId === id); if (qtyInCart(id) + 1 > (b.stok[outlet] || 0)) return toast('Stok sparepart tidak cukup', 'bad'); if (c) c.qty++; else S.cart.push({ barangId: b.id, nama: b.nama, kat: 'service', qty: 1, harga: 0 }); renderCart(f, outlet); reSum(); });
    renderCart(f, outlet);
  }

  function renderCart(f, outlet) {
    const c = $('#b-cart', f);
    if (!c) return;
    if (!S.cart.length) { c.innerHTML = '<p class="muted small">Belum ada sparepart.</p>'; return; }
    c.innerHTML = `<table class="t"><tbody>${S.cart.map((i, idx) => `<tr><td>${esc(i.nama)}</td><td><div class="row"><button class="btn sm" data-dec="${idx}">−</button><b>${i.qty}</b><button class="btn sm" data-inc="${idx}">+</button></div></td><td class="num">modal ${fmtNum(itemModal(i, outlet))}</td><td><button class="btn sm danger" data-del="${idx}">×</button></td></tr>`).join('')}</tbody></table>`;
    $$('[data-dec]', c).forEach((b) => (b.onclick = () => { const i = S.cart[+b.dataset.dec]; i.qty--; if (i.qty <= 0) S.cart.splice(+b.dataset.dec, 1); renderCart(f, outlet); renderSum(outlet); }));
    $$('[data-inc]', c).forEach((b) => (b.onclick = () => { const i = S.cart[+b.dataset.inc]; const br = barangOf(i.barangId); if (qtyInCart(i.barangId) + 1 <= (br.stok[outlet] || 0)) i.qty++; else toast('Stok tidak cukup', 'bad'); renderCart(f, outlet); renderSum(outlet); }));
    $$('[data-del]', c).forEach((b) => (b.onclick = () => { S.cart.splice(+b.dataset.del, 1); renderCart(f, outlet); renderSum(outlet); }));
  }

  /* perkiraan modal FIFO baris keranjang (sebelum disimpan); item PPOB tanpa barang = modal paket */
  function itemModal(i, outlet) {
    const b = barangOf(i.barangId);
    if (!b) return (i.paketModal || 0) * i.qty;
    const idx = S.cart.indexOf(i);
    const before = sum(S.cart.filter((c, k) => c.barangId === i.barangId && k < idx), (c) => c.qty);
    const ind = b.isi > 0 ? App.indukKeteng(b) : null;
    const st = Math.max(0, b.stok[outlet] || 0);
    let mod;
    if (ind && !i.custom && before + i.qty > st) {
      const dariStok = Math.max(0, Math.min(i.qty, st - before));
      mod = (dariStok ? App.fifoModal(b, outlet, before + dariStok) - App.fifoModal(b, outlet, before) : 0) + (i.qty - dariStok) * Math.round(App.hargaAktif(ind, outlet).modal / b.isi);
    } else mod = App.fifoModal(b, outlet, before + i.qty) - App.fifoModal(b, outlet, before);
    return mod + (i.paketModal || 0) * i.qty;
  }

  /* hitung nilai transaksi dari state */
  function compute(outlet) {
    const m = menuById(S.menu);
    const r = { nominal: S.nominal, admin: S.admin, modal: 0, total: 0, laba: 0, biayaServer: 0, biayaBank: 0 };
    if (m.tipe === 'bank' || m.tipe === 'ewallet') {
      r.total = S.menu === 'tarik' || S.menu === 'gestun' ? S.nominal : S.nominal + S.admin;
      r.biayaBank = S.biayaBank || 0;
      r.modal = r.biayaBank;
      r.laba = S.admin - r.biayaBank;
    } else if (m.tipe === 'barang' || m.tipe === 'vfisik') {
      r.total = sum(S.cart, (i) => i.harga * i.qty) - (S.diskon || 0); r.modal = sum(S.cart, (i) => itemModal(i, outlet)); r.laba = r.total - r.modal; r.nominal = r.total;
    } else if (m.tipe === 'service') {
      r.total = S.nominal; r.modal = sum(S.cart, (i) => itemModal(i, outlet)); r.laba = r.total - r.modal;
    }
    r.labaSistem = r.laba; r.modalSistem = r.modal;
    /* custom modal / laba */
    if (S.customOn && S.cMode) {
      const income = r.laba + r.modal;
      if (S.cMode === 'modal') { r.modal = S.cVal; r.laba = income - S.cVal; }
      else { r.laba = S.cVal; r.modal = income - S.cVal; }
      r.custom = true;
    }
    return r;
  }

  /* ringkasan (halaman service) */
  function renderSum(outlet) {
    const el = $('#pos-sum');
    if (!el) return;
    const r = compute(outlet);
    const showLaba = App.can('laporan');
    const lines = [['Perangkat', S.service.perangkat || '-'], ['Sparepart (modal)', rp(r.modalSistem)]];
    el.innerHTML = `<div class="summary-box">${lines.map(([k, v]) => `<div class="ln"><span class="muted">${esc(k)}</span><span>${esc(v)}</span></div>`).join('')}
      <div class="ln tot"><span>Total bayar</span><span>${rp(r.total)}</span></div>
      ${showLaba ? `<div class="ln small"><span class="muted">Modal</span><span>${rp(r.modal)}</span></div><div class="ln small"><span class="muted">Laba${r.custom ? ' (custom)' : ''}</span><span>${rp(r.laba)}</span></div>` : ''}
      <div class="ln small"><span class="muted">Masuk ke</span><span>${esc(App.kanalNama(S.kanalMasuk))}</span></div>
    </div>
    ${showLaba ? `<div class="custom-box">
      <label class="row small"><input type="checkbox" id="c-on" ${S.customOn ? 'checked' : ''}> <b>Custom modal / laba</b> <span class="muted">untuk transaksi ini</span></label>
      ${S.customOn ? `<div class="grid g2" style="margin-top:8px">
        <label class="f">Modal<input id="c-modal" data-money value="${fmtNum(r.modal)}"></label>
        <label class="f">Laba<input id="c-laba" data-money value="${r.laba < 0 ? '-' : ''}${fmtNum(Math.abs(r.laba))}"></label></div>
        <p class="small muted" style="margin:4px 0 0">Ubah salah satu, yang lain menyesuaikan. Sistem: modal ${rp(r.modalSistem)} · laba ${rp(r.labaSistem)}.</p>` : ''}
    </div>` : ''}
    <button class="btn primary block" id="pos-save" data-enter style="margin-top:12px;padding:12px">${App.ic('check', 16)} Simpan & cetak nota</button>
    <button class="btn block" id="pos-reset" style="margin-top:8px">Batal / kosongkan</button>`;
    App.moneyInputs(el);
    $('#pos-save').onclick = () => save(outlet);
    $('#pos-reset').onclick = () => { S = newState(S.menu); renderForm(outlet); };
    const con = $('#c-on', el);
    if (con) con.onchange = () => { S.customOn = con.checked; S.cMode = ''; renderSum(outlet); };
    const upd = (mode, inp, other) => {
      S.cMode = mode; S.cVal = num(inp.value);
      const r2 = compute(outlet);
      const o = $(other, el); const v = mode === 'modal' ? r2.laba : r2.modal;
      o.value = (v < 0 ? '-' : '') + fmtNum(Math.abs(v));
    };
    if ($('#c-modal', el)) {
      $('#c-modal', el).addEventListener('input', (e) => upd('modal', e.target, '#c-laba'));
      $('#c-laba', el).addEventListener('input', (e) => upd('laba', e.target, '#c-modal'));
      ['#c-modal', '#c-laba'].forEach((q) => $(q, el).addEventListener('change', () => renderSum(outlet)));
    }
  }

  /* ---------- koneksi server pulsa ---------- */
  /* ---------- koneksi server pulsa ---------- */
  App.serverProcess = async (srv, { kode, tujuan, ref }) => {
    if (srv.mode === 'demo') {
      await new Promise((r) => setTimeout(r, 700));
      const isToken = /PLN/i.test(kode);
      const sn = isToken ? Array.from({ length: 20 }, () => Math.floor(Math.random() * 10)).join('') : 'SIM' + Date.now().toString().slice(-10);
      return { ok: true, sn, raw: `SIMULASI: ${kode}.${tujuan} SUKSES SN:${sn}`, demo: true };
    }
    const a = srv.api || {};
    if (!a.url) return { ok: false, raw: 'URL server belum diisi di Pengaturan → Server Pulsa.' };
    const parse = (txt) => {
      const m = txt.match(new RegExp(a.snRegex || 'SN[:= ]+([A-Za-z0-9\\-/]+)', 'i'));
      const gagal = /gagal|failed|error|salah/i.test(txt) && !m;
      return { ok: !!m && !gagal, pending: !m && !gagal, sn: m ? m[1] : '', raw: txt.slice(0, 400) };
    };
    if (App.cloud && App.cloud.on) {
      try { const r = await App.cloud.h2h({ serverId: srv.id, kode, tujuan, ref }); return parse(r.text || ''); }
      catch (e) { return { ok: false, raw: 'Proxy cloud: ' + e.message + ' — isi SN manual bila transaksi sudah diproses.' }; }
    }
    let url = a.template.replace('{url}', a.url).replace('{member}', encodeURIComponent(a.member)).replace('{pin}', encodeURIComponent(a.pin)).replace('{password}', encodeURIComponent(a.password)).replace('{kode}', encodeURIComponent(kode)).replace('{tujuan}', encodeURIComponent(tujuan)).replace('{ref}', encodeURIComponent(ref));
    if (a.proxy) url = a.proxy + encodeURIComponent(url);
    try {
      const res = await fetch(url);
      return parse(await res.text());
    } catch (e) {
      return { ok: false, raw: 'Tidak bisa terhubung ke server (' + e.message + '). Browser memblokir akses langsung (CORS) — butuh proxy di server cloud. Untuk sementara isi SN manual.' };
    }
  };

  /* ---------- simpan ---------- */
  async function save(outlet, after) {
    const m = menuById(S.menu);
    const r = compute(outlet);
    const u = App.user();
    const err = (s) => { toast(s, 'bad'); return null; };
    if (m.tipe === 'bank' || m.tipe === 'ewallet') {
      if (r.nominal < 1000) return err('Isi nominal');
      if (['transfer', 'setor', 'ewallet'].includes(S.menu) && !S.tujuan.nomor) return err('Isi nomor rekening / akun tujuan');
      if (m.tipe === 'ewallet' && S.sumber === 'server' && !S.serverId) return err('Pilih server pulsa');
      if (S.kanalMasuk === (m.tipe === 'ewallet' && S.sumber === 'server' ? S.serverId : S.kanalKeluar)) return err('Kanal masuk dan keluar tidak boleh sama');
      if (S.adminVia === 'split' && S.adminCash + S.adminQris !== r.admin) return err('Split bill: tunai + QRIS harus sama dengan biaya admin');
      if (S.adminVia === 'potong' && r.admin >= r.nominal) return err('Admin lebih besar dari nominal');
      if (r.laba < 0 && !(await App.ask(`Potongan admin (${rp(r.biayaServer + r.biayaBank)}) lebih besar dari biaya admin ke pelanggan. Laba transaksi ini ${rp(r.laba)}. Tetap simpan?`, { ok: 'Simpan' }))) return;
    }
    if (m.tipe === 'sp') {
      if (!S.produkId) return err('Pilih produk');
      if (!S.tujuan.nomor) return err('Isi nomor tujuan');
      if (!S.serverId) return err('Pilih server');
      const p = DB.produkSP.find((x) => x.id === S.produkId);
      if (p.adminSaja && !S.nominal) return err('Isi jumlah tagihan');
      if (S.menu === 'token' && S.sn.replace(/\D/g, '').length < 16) { if (!(await App.ask('Nomor token belum diisi lengkap. Simpan tetap?', { ok: 'Simpan' }))) return; }
    }
    if (isItemMenu() && !S.cart.length) return err('Keranjang kosong');
    if (isItemMenu() && S.bayar && S.bayar < r.total) return err('Uang dibayar kurang');
    if (m.tipe === 'service' && (!S.service.perangkat || !r.total)) return err('Isi perangkat dan biaya service');
    /* cek stok sekali lagi (data bisa berubah dari perangkat lain) */
    for (const id of new Set(S.cart.map((i) => i.barangId).filter(Boolean))) {
      const b = barangOf(id); if (!b) return err('Barang tidak ditemukan');
      const butuh = qtyInCart(id);
      const ada = S.menu === 'service' || S.cart.some((i) => i.barangId === id && i.custom) ? (b.stok[outlet] || 0) : App.stokJual(b, outlet);
      if (butuh > ada) return err(`Stok ${b.nama} tidak cukup (sisa ${ada})`);
    }
    const p = DB.produkSP.find((x) => x.id === S.produkId);
    const kat = isItemMenu() ? S.cart[0].kat : m.kat;
    const via = S.menu === 'tarik' || S.menu === 'transfer' ? S.adminVia : undefined;
    const t = {
      id: uid(), no: App.nextNo({ bank: 'TRX', ewallet: 'EW', sp: 'SP', barang: 'BR', vfisik: 'VC', service: 'SV' }[m.tipe] || 'TRX'), outletId: outlet, kasirId: u.id, waktu: new Date().toISOString(),
      menu: S.menu, kat, nominal: r.nominal, admin: r.admin, modal: r.modal, total: r.total, laba: r.laba,
      kanalMasuk: S.kanalMasuk,
      kanalKeluar: m.tipe === 'ewallet' && S.sumber === 'server' ? S.serverId : m.tipe === 'bank' || m.tipe === 'ewallet' ? S.kanalKeluar : undefined,
      serverId: m.tipe === 'sp' || (m.tipe === 'ewallet' && S.sumber === 'server') ? S.serverId : undefined,
      sumber: m.tipe === 'ewallet' ? S.sumber : undefined,
      biayaServer: r.biayaServer || undefined, biayaBank: r.biayaBank || undefined,
      adminVia: via, adminCash: via === 'split' ? S.adminCash : undefined, adminQris: via === 'split' ? S.adminQris : undefined, adminQrisKanal: via === 'split' ? S.adminQrisKanal : undefined,
      produkId: p ? p.id : undefined, produkNama: p ? p.nama : undefined,
      tujuan: { ...S.tujuan }, sn: S.sn, pelangganId: S.pelangganId, hpKonsumen: S.hp, catatan: S.catatan, status: 'sukses',
      items: isItemMenu() || m.tipe === 'service' ? S.cart.map((i) => ({ ...i })) : undefined,
      bayar: isItemMenu() ? S.bayar || r.total : undefined, diskon: S.diskon || undefined, splitQris: S.split || undefined,
      service: m.tipe === 'service' ? { ...S.service } : undefined,
      custom: r.custom ? { modalSistem: r.modalSistem, labaSistem: r.labaSistem } : undefined,
    };
    /* stok: buka bungkus keteng bila perlu, modal FIFO per item */
    (t.items || []).forEach((i) => {
      const b = barangOf(i.barangId);
      if (!b) { i.modal = i.paketModal || 0; return; }
      if (!i.custom && S.menu !== 'service') { const n = App.bukaBungkus(b, outlet, i.qty, t.no); if (n) i.bukaBungkus = n; }
      i.modal = Math.round((App.fifoModal(b, outlet, i.qty) + (i.paketModal || 0) * i.qty) / i.qty);
      b.stok[outlet] = (b.stok[outlet] || 0) - i.qty;
      DB.mutasiStok.push({ id: uid(), barangId: b.id, outletId: outlet, qty: -i.qty, sumber: m.tipe === 'service' ? 'service' : 'penjualan', ref: t.no, waktu: t.waktu, userId: u.id });
    });
    if (t.items && t.items.length) {
      /* diskon dibagi ke item sesuai porsi nilai jual (laporan per kategori tetap cocok) */
      if (t.diskon) { const omz0 = sum(t.items, (i) => i.harga * i.qty) || 1; let rest = t.diskon; t.items.forEach((i, k) => { const d = k === t.items.length - 1 ? rest : Math.round((t.diskon * i.harga * i.qty) / omz0); i.diskon = d; rest -= d; }); }
      if (!r.custom) { const sistem = sum(t.items, (i) => i.modal * i.qty); t.modal = sistem; t.laba = t.total - sistem; }
      else if (isItemMenu()) {
        /* custom modal dibagi ke item sesuai porsi nilai jual (laporan per kategori tetap cocok) */
        const omz = sum(t.items, (i) => i.harga * i.qty - (i.diskon || 0)) || 1;
        t.items.forEach((i) => (i.modal = ((r.modal * (i.harga * i.qty - (i.diskon || 0))) / omz) / i.qty));
      }
    }
    /* simpan ke pelanggan */
    /* transfer / tarik / gesek: nama + nomor rekening otomatis jadi data pelanggan langganan */
    if (['transfer', 'tarik', 'gestun'].includes(S.menu) && S.tujuan.nomor) {
      const ada = App.cariRekening(S.tujuan.nomor);
      /* cocokkan nama hanya dengan pelanggan outlet ini, supaya data antar-outlet tidak tercampur */
      const plgOutletIni = (x) => x.outletId === t.outletId || DB.transaksi.some((y) => y.pelangganId === x.id && y.outletId === t.outletId);
      let pl = ada ? ada.p : S.tujuan.atasNama ? DB.pelanggan.find((x) => x.nama.toLowerCase() === S.tujuan.atasNama.toLowerCase() && plgOutletIni(x)) : null;
      if (!pl) { pl = { id: uid(), outletId: t.outletId, nama: S.tujuan.atasNama || 'Pelanggan ' + S.tujuan.nomor.slice(-4), hp: '', catatan: 'Otomatis dari ' + menuById(S.menu).nama, langganan: true, akun: [] }; DB.pelanggan.push(pl); }
      pl.langganan = true;
      const ak = ada && ada.p === pl ? ada.akun : null;
      if (ak) { if (S.tujuan.atasNama) ak.atasNama = S.tujuan.atasNama; if (S.tujuan.penyedia) ak.penyedia = S.tujuan.penyedia; }
      else pl.akun.push({ id: uid(), jenis: DB.kanal.some((k) => k.tipe === 'ewallet' && k.nama === S.tujuan.penyedia) ? 'ewallet' : 'bank', penyedia: S.tujuan.penyedia || '-', nomor: S.tujuan.nomor, atasNama: S.tujuan.atasNama || '' });
      t.pelangganId = pl.id;
    } else if (S.simpanPlg && S.tujuan.nomor) {
      let pl = S.pelangganId ? DB.pelanggan.find((x) => x.id === S.pelangganId) : null;
      if (!pl) { pl = { id: uid(), outletId: t.outletId, nama: S.tujuan.atasNama || 'Pelanggan', hp: S.hp || '', catatan: '', akun: [] }; DB.pelanggan.push(pl); t.pelangganId = pl.id; }
      if (!pl.akun.some((a) => a.nomor === S.tujuan.nomor)) pl.akun.push({ id: uid(), jenis: m.tipe === 'ewallet' ? 'ewallet' : 'bank', penyedia: S.tujuan.penyedia, nomor: S.tujuan.nomor, atasNama: S.tujuan.atasNama || '' });
    }
    DB.transaksi.push(t);
    App.log('transaksi', `${t.no} ${menuById(t.menu).nama} ${rp(t.total)}${t.custom ? ' (laba custom)' : ''}`);
    App.save();
    toast('Transaksi tersimpan', 'good');
    S = newState(S.menu);
    if (after) after(t);
    App.render();
    App.showReceipt(t);
    return t;
  }

  /* ---------- daftar transaksi hari ini ---------- */
  function renderToday(outlet, filter) {
    const [a, b] = App.isoRange(dstr(), dstr());
    const list = DB.transaksi.filter((t) => t.outletId === outlet && t.waktu >= a && t.waktu <= b && (!filter || filter(t))).sort((x, y) => y.waktu.localeCompare(x.waktu));
    const el = $('#pos-today');
    if (!list.length) { el.innerHTML = '<p class="muted">Belum ada transaksi hari ini.</p>'; return; }
    el.innerHTML = App.trxTable(list);
    App.bindTrxTable(el);
  }

  /* tabel transaksi (dipakai kasir & riwayat) */
  App.trxKet = (t) => {
    const full = App.can('pelanggan.full');
    return t.produkNama || (t.items ? t.items.map((i) => i.nama + '×' + i.qty).join(', ') : '') || [t.tujuan?.penyedia, t.tujuan?.nomor ? (full ? t.tujuan.nomor : maskNo(t.tujuan.nomor)) : '', t.tujuan?.atasNama].filter(Boolean).join(' · ');
  };
  App.viaNama = (t) => (t.adminVia ? VIA[t.adminVia][1] : t.menu === 'tarik' || t.menu === 'transfer' ? 'Tunai' : '');
  App.trxTable = (list, { outletCol = false, actions = true } = {}) => {
    const showLaba = App.can('laporan');
    return `<div class="tbl-wrap"><table class="t"><thead><tr><th>Waktu</th><th>No</th>${outletCol ? '<th>Outlet</th>' : ''}<th>Menu</th><th>Tujuan / Keterangan</th><th class="num">Total</th>${showLaba ? '<th class="num">Laba</th>' : ''}<th>Kasir</th>${actions ? '<th></th>' : ''}</tr></thead><tbody>${list
      .map((t) => `<tr style="${t.status === 'batal' ? 'opacity:.5;text-decoration:line-through' : ''}"><td class="small">${fmtTglJam(t.waktu)}</td><td class="small">${esc(t.no)}</td>${outletCol ? `<td class="small">${esc(App.outletName(t.outletId).replace('MU Komunika ', ''))}</td>` : ''}<td>${menuById(t.menu).ic} ${esc(menuById(t.menu).nama)}${App.viaNama(t) ? `<div class="small muted">admin: ${esc(App.viaNama(t))}</div>` : ''}</td><td class="small">${esc(App.trxKet(t))}</td><td class="num">${rp(t.total)}</td>${showLaba ? `<td class="num">${rp(t.laba)}${t.custom ? ' <span class="badge" title="Laba/modal diubah manual">custom</span>' : ''}</td>` : ''}<td class="small">${esc(App.userName(t.kasirId))}</td>${actions ? `<td><div class="row"><button class="btn sm" data-r="${t.id}">Struk</button>${t.status !== 'batal' ? `<button class="btn sm danger" data-b="${t.id}">Batal</button>` : ''}</div></td>` : ''}</tr>`)
      .join('')}</tbody></table></div>`;
  };
  App.bindTrxTable = (el) => {
    $$('[data-r]', el).forEach((b) => (b.onclick = () => App.showReceipt(DB.transaksi.find((t) => t.id === b.dataset.r))));
    $$('[data-b]', el).forEach((b) => (b.onclick = () => App.cancelTrx(DB.transaksi.find((t) => t.id === b.dataset.b))));
  };

  App.cancelTrx = async (t) => {
    const alasan = await App.askText('Batalkan transaksi ' + t.no, 'Alasan pembatalan', { ok: App.can('trx.edit') ? 'Batalkan' : 'Ajukan batal' });
    if (!alasan) return;
    if (!App.can('trx.edit')) {
      t.ajuanBatal = { alasan, oleh: App.user().id, waktu: new Date().toISOString() };
      App.log('ajuan batal', `${t.no}: ${alasan}`);
      App.save();
      toast('Pengajuan batal dikirim ke owner/admin');
      return;
    }
    t.status = 'batal';
    t.batal = { alasan, oleh: App.user().id, waktu: new Date().toISOString() };
    (t.items || []).forEach((i) => { const b = barangOf(i.barangId); if (b) { b.stok[t.outletId] = (b.stok[t.outletId] || 0) + i.qty; DB.mutasiStok.push({ id: uid(), barangId: b.id, outletId: t.outletId, qty: i.qty, modal: Math.max(0, (i.modal || 0) - (i.paketModal || 0)), jual: i.custom ? undefined : i.harga, sumber: 'batal', ref: t.no, waktu: new Date().toISOString(), userId: App.user().id }); } });
    App.log('batal transaksi', `${t.no}: ${alasan}`);
    App.save();
    toast('Transaksi dibatalkan (tercatat di log)');
    App.render();
  };
})();
