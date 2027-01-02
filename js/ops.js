/* Kas Laci, Aset Digital, Inventory, Pembelian Stok, Supplier, Pelanggan */
'use strict';
(() => {
  const pickOutlet = (el, title) => { el.innerHTML = `<div class="card"><h2>${title}</h2><p>Pilih salah satu outlet di bagian atas.</p></div>`; };
  const shortOutlet = (o) => (o.nama || '').replace('MU Komunika ', '');
  const kanalGroups = () => [
    ['cash', App.kanalAktif().filter((k) => k.tipe === 'cash')],
    ['bank', App.kanalAktif().filter((k) => App.grupKanal(k) === 'bank')],
    ['ewallet', App.kanalAktif().filter((k) => k.tipe === 'ewallet')],
    ['server', App.kanalAktif().filter((k) => k.tipe === 'server')],
  ];
  const saldoOf = (outlet) => {
    if (outlet !== 'all') return App.saldoNow(outlet).saldo;
    const tot = {};
    App.outletsOf('all').forEach((o) => { const s = App.saldoNow(o.id).saldo; Object.entries(s).forEach(([k, v]) => (tot[k] = (tot[k] || 0) + v)); });
    return tot;
  };
  const todayRange = () => { const [a, b] = App.isoRange(dstr(), dstr()); return [a, b]; };

  /* =================== KAS LACI =================== */
  /* semua pergerakan uang laci (cash) dalam rentang waktu */
  App.cashEntries = (outlet, a, b) => {
    const E = [];
    DB.transaksi.forEach((t) => {
      if (t.outletId !== outlet || t.status === 'batal' || t.waktu < a || t.waktu > b) return;
      const amt = sum(App.flowsOf(t).filter((f) => f.kanal === 'cash'), (f) => f.amt);
      if (amt) E.push({ waktu: t.waktu, jenis: 'trx', grup: menuById(t.menu).nama, ket: `${menuById(t.menu).nama}${App.trxKet(t) ? ': ' + App.trxKet(t) : ''}${t.adminVia ? ' · admin ' + App.viaNama(t).toLowerCase() : ''}`, amt, ref: t.no });
    });
    DB.pengeluaran.forEach((p) => { if (p.outletId === outlet && (p.kanal || 'cash') === 'cash' && p.waktu >= a && p.waktu <= b) E.push({ waktu: p.waktu, jenis: 'peng', grup: 'Pengeluaran: ' + p.kategori, ket: `${p.kategori}${p.ket ? ' — ' + p.ket : ''}`, amt: -p.nominal }); });
    DB.mutasiSaldo.forEach((m) => {
      if (m.outletId !== outlet || m.waktu < a || m.waktu > b) return;
      if (m.ke === 'cash') E.push({ waktu: m.waktu, jenis: 'tambah', grup: m.dari === LUAR ? 'Tambah duit (modal)' : 'Tarik dari ' + App.kanalNama(m.dari), ket: `Tambah duit dari ${App.kanalNama(m.dari)}${m.ket ? ' — ' + m.ket : ''}`, amt: m.nominal });
      if (m.dari === 'cash') E.push({ waktu: m.waktu, jenis: 'tarik', grup: m.ke === LUAR ? 'Tarik duit (prive / setor owner)' : 'Setor ke ' + App.kanalNama(m.ke), ket: `Tarik duit ke ${App.kanalNama(m.ke)}${m.ket ? ' — ' + m.ket : ''}`, amt: -m.nominal - (m.biaya || 0) });
    });
    return E.sort((x, y) => y.waktu.localeCompare(x.waktu));
  };

  App.views.kas = (el) => {
    const outlet = App.outletId();
    if (outlet === 'all') return pickOutlet(el, 'Kas Laci');
    const u = App.user();
    const sh = App.openShift(outlet);
    const { saldo } = App.saldoNow(outlet);
    const [a, b] = todayRange();
    const E = App.cashEntries(outlet, a, b);
    const tambah = sum(E.filter((e) => e.jenis === 'tambah'), (e) => e.amt);
    const masukTrx = sum(E.filter((e) => e.jenis === 'trx' && e.amt > 0), (e) => e.amt);
    const keluar = -sum(E.filter((e) => e.amt < 0), (e) => e.amt);
    const grp = (list) => Object.entries(groupBy(list, (e) => e.grup)).map(([g, ls]) => [g, sum(ls, (e) => e.amt), ls.length]).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]));
    let h = `<div class="page-head"><div class="ph-ic">📒</div><div><h1>Kas Laci</h1><span class="muted">${esc(App.outletName(outlet))} · uang fisik di laci kasir</span></div><span class="grow"></span>
      <div class="row">${sh ? `<button class="btn" id="b-peng">➖ Catat pengeluaran</button><button class="btn tone-bank" id="b-tambah">⬇️ Tambah Duit</button><button class="btn tone-bad" id="b-tarik">⬆️ Tarik Duit</button><button class="btn primary" id="b-tutup">🔒 Tutup Kas</button>` : ''}</div></div>`;
    if (!sh) {
      const last = DB.shifts.filter((s) => s.outletId === outlet && s.status === 'closed').sort((x, y) => y.tutup.localeCompare(x.tutup))[0];
      const awal = last ? last.saldoFisik : {};
      h += `<div class="card"><div class="card-head"><h2>Buka Kas Laci</h2><span class="muted small">Saldo diisi dari tutup kas terakhir; sesuaikan bila berbeda.</span></div>
        <form id="f-buka">
        ${kanalGroups().filter(([, ks]) => ks.length).map(([g, ks]) => `<h3 style="margin-top:8px;color:${GRUP_ASET[g].warna}">${GRUP_ASET[g].ic} ${GRUP_ASET[g].nama}</h3><div class="grid g4">${ks.map((k) => `<label class="f">${esc(k.nama)}<input data-money data-k="${k.id}" value="${awal[k.id] || ''}"></label>`).join('')}</div>`).join('')}
        <div class="row" style="margin-top:14px"><b>Total saldo awal: <span id="tot-awal"></span></b><span class="grow"></span><button class="btn primary">Buka Kas</button></div></form></div>`;
    } else {
      h += `<div class="grid g4" style="margin-bottom:16px">
          <div class="stat tone-bank"><div class="lbl">Tambah duit hari ini</div><div class="val">${rp(tambah)}</div><div class="sub">Mutasi masuk laci</div></div>
          <div class="stat tone-good"><div class="lbl">Tunai masuk</div><div class="val">${rp(masukTrx)}</div><div class="sub">Dari transaksi hari ini</div></div>
          <div class="stat tone-bad"><div class="lbl">Pengeluaran laci</div><div class="val">${rp(keluar)}</div><div class="sub">Total uang keluar</div></div>
          <div class="stat hl"><div class="lbl">Sisa laci (fisik)</div><div class="val">${rp(saldo.cash || 0)}</div><div class="sub">Wajib sinkron saat tutup kas</div></div>
        </div>
        <div class="grid g3">
          <div class="card"><h3>📈 Rincian kas masuk</h3><table class="t"><tbody>${grp(E.filter((e) => e.amt > 0)).map(([g, v, n]) => `<tr><td>${esc(g)} <span class="small muted">×${n}</span></td><td class="num pos">+${rp(v)}</td></tr>`).join('') || '<tr><td class="muted">Belum ada.</td></tr>'}</tbody><tfoot><tr><td>Total masuk</td><td class="num">${rp(tambah + masukTrx)}</td></tr></tfoot></table></div>
          <div class="card"><h3>📉 Rincian kas keluar</h3><table class="t"><tbody>${grp(E.filter((e) => e.amt < 0)).map(([g, v, n]) => `<tr><td>${esc(g)} <span class="small muted">×${n}</span></td><td class="num neg">${rp(v)}</td></tr>`).join('') || '<tr><td class="muted">Belum ada.</td></tr>'}</tbody><tfoot><tr><td>Total keluar</td><td class="num">${rp(-keluar)}</td></tr></tfoot></table>
            <p class="small muted" style="margin:8px 0 0">Saldo awal laci: <b>${rp(sh.saldoAwal.cash || 0)}</b> · dibuka ${fmtTglJam(sh.buka)} oleh ${esc(App.userName(sh.kasirId))}</p></div>
          <div class="card"><h3>🧾 Log laci kasir</h3><div class="log-list">${E.map((e) => `<div class="log-it"><div><b>${esc(e.ket)}</b><div class="small muted">${tstr(new Date(e.waktu))}${e.ref ? ' · ' + esc(e.ref) : ''}</div></div><span class="${e.amt < 0 ? 'neg' : 'pos'}">${e.amt > 0 ? '+' : ''}${rp(e.amt)}</span></div>`).join('') || '<p class="muted">Belum ada pergerakan laci hari ini.</p>'}</div></div>
        </div>`;
    }
    /* riwayat tutup kas */
    const hist = DB.shifts.filter((s) => s.outletId === outlet && s.status === 'closed').sort((x, y) => y.tutup.localeCompare(x.tutup)).slice(0, 30);
    h += `<div class="card"><h3>Riwayat tutup kas (30 terakhir)</h3><div class="tbl-wrap"><table class="t"><thead><tr><th>Tanggal</th><th>Kasir</th><th class="num">Laci awal</th><th class="num">Laci akhir (fisik)</th><th class="num">Total sistem</th><th class="num">Total fisik</th><th class="num">Selisih</th><th>Keterangan</th><th>Status</th></tr></thead><tbody>
      ${hist.map((s) => `<tr><td>${fmtTgl(s.buka)}</td><td>${esc(App.userName(s.kasirId))}</td><td class="num">${rp((s.saldoAwal || {}).cash || 0)}</td><td class="num">${rp((s.saldoFisik || {}).cash || 0)}</td><td class="num">${rp(sum(Object.values(s.saldoSistem || {})))}</td><td class="num">${rp(sum(Object.values(s.saldoFisik || {})))}</td><td class="num"><span class="badge ${s.selisih < 0 ? 'bad' : s.selisih > 0 ? 'warn' : 'good'}">${rp(s.selisih)}</span></td><td class="small">${esc(s.ket || '')}</td>
        <td>${s.selisih ? (App.can('kas.approve') ? `<select data-ap="${s.id}">${[['', 'Perlu ditinjau'], ['ok', 'Disetujui (wajar)'], ['kekurangan', 'Kekurangan kasir (potong gaji)'], ['diganti', 'Sudah diganti']].map(([v, n]) => `<option value="${v}" ${s.approval === v ? 'selected' : ''}>${n}</option>`).join('')}</select>` : `<span class="badge">${esc({ ok: 'Disetujui', kekurangan: 'Potong gaji', diganti: 'Diganti' }[s.approval] || 'Ditinjau')}</span>`) : '<span class="badge good">Pas</span>'}</td></tr>`).join('') || '<tr><td colspan="9" class="muted">Belum ada.</td></tr>'}
      </tbody></table></div></div>`;
    el.innerHTML = h;
    App.moneyInputs(el);

    $$('[data-ap]', el).forEach((s) => (s.onchange = () => { const x = DB.shifts.find((y) => y.id === s.dataset.ap); x.approval = s.value; App.log('tinjau selisih', `${fmtTgl(x.buka)} ${App.userName(x.kasirId)} → ${s.value}`); App.save(); toast('Status selisih disimpan'); }));
    const fb = $('#f-buka', el);
    if (fb) {
      const tot = () => ($('#tot-awal', el).textContent = rp(sum($$('input[data-k]', fb), (i) => num(i.value))));
      fb.addEventListener('input', tot); tot();
      fb.onsubmit = (e) => {
        e.preventDefault();
        const saldoAwal = {};
        $$('input[data-k]', fb).forEach((i) => (saldoAwal[i.dataset.k] = num(i.value)));
        DB.shifts.push({ id: uid(), outletId: outlet, kasirId: u.id, buka: new Date().toISOString(), saldoAwal, status: 'open' });
        App.log('buka kas', App.outletName(outlet));
        App.save(); toast('Kas laci dibuka', 'good'); App.render();
      };
    }
    if (sh) {
      $('#b-peng', el).onclick = () => App.formPengeluaran(outlet);
      $('#b-tambah', el).onclick = () => App.formMutasi(outlet, { dari: LUAR, ke: 'cash', title: '⬇️ Tambah duit ke laci', lockKe: true });
      $('#b-tarik', el).onclick = () => App.formMutasi(outlet, { dari: 'cash', ke: LUAR, title: '⬆️ Tarik duit dari laci', lockDari: true });
      $('#b-tutup', el).onclick = () => tutupKas(outlet, sh);
    }
  };

  App.formPengeluaran = (outlet) => {
    const sal = App.saldoNow(outlet).saldo;
    App.modal('Catat pengeluaran', `<div class="grid g2">
      <label class="f">Kategori<select id="p-kat">${['Uang makan', 'Bensin', 'Sampah', 'Air', 'Listrik', 'Belanja toko', 'Kasbon karyawan', 'Lainnya'].map((x) => `<option>${x}</option>`).join('')}</select></label>
      <label class="f">Nominal<input id="p-nom" data-money></label>
      <label class="f">Dibayar dari<select id="p-k">${App.kanalOpts(App.kanalAktif().filter((k) => k.tipe !== 'server'), 'cash', sal)}</select></label>
      <label class="f" id="p-kar-w" style="display:none">Karyawan<select id="p-kar">${DB.users.filter((x) => x.role !== 'owner').map((x) => `<option value="${x.id}">${esc(x.nama)}</option>`).join('')}</select></label>
      <label class="f" style="grid-column:1/-1">Keterangan<input id="p-ket"></label></div>
      <p class="small muted">Untuk beban rutin toko (listrik, wifi, gaji, dll) sebagai laporan saja, pakai <b>Dashboard → Beban Toko</b>.</p>`, {
      foot: '<button class="btn primary" id="p-save">Simpan</button>',
      onMount: (m, close) => {
        App.moneyInputs(m);
        $('#p-kat', m).onchange = () => ($('#p-kar-w', m).style.display = $('#p-kat', m).value === 'Kasbon karyawan' ? '' : 'none');
        $('#p-save', m).onclick = () => {
          const nominal = num($('#p-nom', m).value);
          if (!nominal) return toast('Isi nominal', 'bad');
          const kat = $('#p-kat', m).value;
          const p = { id: uid(), outletId: outlet, kasirId: App.user().id, waktu: new Date().toISOString(), kategori: kat, nominal, kanal: $('#p-k', m).value, ket: $('#p-ket', m).value };
          DB.pengeluaran.push(p);
          if (kat === 'Kasbon karyawan') DB.kasbon.push({ id: uid(), userId: $('#p-kar', m).value, tanggal: dstr(), nominal, ket: p.ket || 'Kasbon dari kas', pengeluaranId: p.id });
          App.log('pengeluaran', `${kat} ${rp(nominal)}`);
          App.save(); close(); toast('Pengeluaran dicatat', 'good'); App.render();
        };
      },
    });
  };

  /* isi saldo / tarik dana / pindah dana antar kanal (termasuk dari / ke luar toko) */
  App.formMutasi = (outlet, { dari = 'cash', ke = 'srv_sagara', title = 'Isi saldo / pindah dana', lockDari = false, lockKe = false } = {}) => {
    const pilihOutlet = !outlet || outlet === 'all';
    const ks = [{ id: LUAR, nama: 'Luar toko (modal / prive owner)' }, ...App.kanalAktif()];
    const o0 = pilihOutlet ? App.outletsOf('all')[0].id : outlet;
    App.modal(title, `<p class="small muted" style="margin-top:0">Contoh: isi deposit Sagara dari BRI, setor uang laci ke BCA, tarik saldo DANA ke laci, atau tambah modal dari owner.</p><div class="grid g2">
      ${pilihOutlet ? `<label class="f" style="grid-column:1/-1">Outlet<select id="m-o">${App.outletsOf('all').map((o) => `<option value="${o.id}">${esc(o.nama)}</option>`).join('')}</select></label>` : ''}
      <label class="f">Dari<select id="m-dari" ${lockDari ? 'disabled' : ''}></select></label>
      <label class="f">Ke<select id="m-ke" ${lockKe ? 'disabled' : ''}></select></label>
      <label class="f">Nominal<input id="m-nom" data-money></label><label class="f">Biaya transfer (jika ada)<input id="m-biaya" data-money></label>
      <label class="f" style="grid-column:1/-1">Keterangan<input id="m-ket"></label></div>`, {
      foot: '<button class="btn primary" id="m-save">Simpan</button>',
      onMount: (m, close) => {
        App.moneyInputs(m);
        const fill = () => {
          const o = pilihOutlet ? $('#m-o', m).value : o0;
          const sal = App.saldoNow(o).saldo;
          const d = $('#m-dari', m).value || dari, k = $('#m-ke', m).value || ke;
          $('#m-dari', m).innerHTML = App.kanalOpts(ks, d, sal);
          $('#m-ke', m).innerHTML = App.kanalOpts(ks, k, sal);
        };
        fill();
        if (pilihOutlet) $('#m-o', m).onchange = fill;
        $('#m-save', m).onclick = () => {
          const nominal = num($('#m-nom', m).value);
          const d = $('#m-dari', m).value, k = $('#m-ke', m).value;
          const o = pilihOutlet ? $('#m-o', m).value : o0;
          if (!nominal || d === k || (d === LUAR && k === LUAR)) return toast('Periksa nominal & kanal', 'bad');
          DB.mutasiSaldo.push({ id: uid(), outletId: o, userId: App.user().id, waktu: new Date().toISOString(), dari: d, ke: k, nominal, biaya: num($('#m-biaya', m).value), ket: $('#m-ket', m).value });
          App.log('mutasi saldo', `${App.kanalNama(d)} → ${App.kanalNama(k)} ${rp(nominal)}`);
          App.save(); close(); toast('Tersimpan', 'good'); App.render();
        };
      },
    });
  };

  function tutupKas(outlet, sh) {
    const { saldo } = App.saldoNow(outlet);
    const rel = App.kanalAktif().filter((k) => sh.saldoAwal[k.id] || saldo[k.id]);
    App.modal('Tutup kas — hitung saldo fisik', `<p class="small muted">Hitung uang fisik laci dan cek saldo setiap rekening / aplikasi, lalu isi angkanya. Selisih dihitung otomatis.</p>
      <table class="t"><thead><tr><th>Kanal</th><th class="num">Saldo sistem</th><th>Saldo fisik / aktual</th><th class="num">Selisih</th></tr></thead><tbody>
      ${rel.map((k) => `<tr><td><span class="dot" style="background:${App.warnaKanal(k)}"></span>${esc(k.nama)}</td><td class="num">${rp(saldo[k.id] || 0)}</td><td><input data-money data-k="${k.id}" value="${saldo[k.id] || ''}" style="width:140px"></td><td class="num" id="sel-${k.id}">Rp0</td></tr>`).join('')}
      </tbody><tfoot><tr><td>Total</td><td class="num">${rp(sum(rel, (k) => saldo[k.id] || 0))}</td><td id="tot-fis"></td><td class="num" id="tot-sel"></td></tr></tfoot></table>
      <label class="f" style="margin-top:10px">Keterangan selisih (wajib jika ada selisih)<input id="t-ket"></label>`, {
      wide: true,
      foot: '<button class="btn primary" id="t-save">Tutup Kas</button>',
      onMount: (m, close) => {
        App.moneyInputs(m);
        const calc = () => {
          let tf = 0, ts = 0;
          $$('input[data-k]', m).forEach((i) => { const d = num(i.value) - (saldo[i.dataset.k] || 0); tf += num(i.value); ts += d; const c = $('#sel-' + i.dataset.k, m); c.innerHTML = `<span class="badge ${d < 0 ? 'bad' : d > 0 ? 'warn' : 'good'}">${rp(d)}</span>`; });
          $('#tot-fis', m).textContent = rp(tf); $('#tot-sel', m).innerHTML = `<b>${rp(ts)}</b>`;
          return ts;
        };
        m.addEventListener('input', calc); calc();
        $('#t-save', m).onclick = () => {
          const sel = calc();
          const ket = $('#t-ket', m).value.trim();
          if (sel && !ket) return toast('Isi keterangan selisih', 'bad');
          const fis = {};
          DB.kanal.forEach((k) => (fis[k.id] = saldo[k.id] || 0));
          $$('input[data-k]', m).forEach((i) => (fis[i.dataset.k] = num(i.value)));
          Object.assign(sh, { tutup: new Date().toISOString(), saldoSistem: { ...saldo }, saldoFisik: fis, selisih: sel, ket, status: 'closed', approval: sel ? '' : 'ok', ditutupOleh: App.user().id });
          App.log('tutup kas', `${App.outletName(outlet)} selisih ${rp(sel)}`);
          App.save(); close(); toast('Kas ditutup', 'good'); App.render();
        };
      },
    });
  }

  /* =================== ASET DIGITAL =================== */
  App.views.aset = (el) => {
    const outlet = App.outletId();
    const owner = App.user().role === 'owner';
    const kelola = App.kelolaPenuh() || owner;
    const sal = saldoOf(outlet);
    const per = outlet === 'all' ? App.outletsOf('all').map((o) => [o, App.saldoNow(o.id).saldo]) : [];
    const grup = ['bank', 'ewallet', 'server'];
    const tot = (g) => sum(App.kanalAktif().filter((k) => App.grupKanal(k) === g), (k) => sal[k.id] || 0);
    const semua = sum(grup, tot);
    const card = (k) => {
      const g = App.grupKanal(k), w = GRUP_ASET[g];
      const v = sal[k.id] || 0;
      return `<div class="aset-card" style="--ac:${w.warna}">
        <div class="ac-top"><span class="ac-ic">${w.ic}</span><div class="grow"><b>${esc(k.nama)}</b><span class="ac-tag">${esc(k.tipe === 'qris' ? 'QRIS' : k.tipe === 'edc' ? 'Mesin EDC' : w.nama)}</span></div>
          ${kelola ? `<button class="ac-ib" data-ed="${k.id}" title="Edit akun / koreksi saldo">${App.ic('edit', 17)}</button><button class="ac-ib del" data-del="${k.id}" title="Hapus akun">${App.ic('trash', 17)}</button>` : ''}</div>
        <div class="ac-lbl">Saldo saat ini</div><div class="ac-val ${v < 0 ? 'neg' : ''}">${rp(v)}</div>
        ${per.length ? `<div class="small muted">${per.map(([o, s]) => `${esc(shortOutlet(o))}: ${rp(s[k.id] || 0)}`).join(' · ')}</div>` : ''}
        ${k.biayaTf ? `<div class="small muted">Admin transfer keluar: ${rp(k.biayaTf)}</div>` : ''}
        ${g === 'server' && v > 0 && v < 300000 ? '<div class="small" style="color:var(--bad)">⚠️ Saldo menipis</div>' : ''}
        <div class="ac-act"><button class="btn sm" data-tarik="${k.id}">↗ Tarik dana</button><button class="btn sm ac-isi" data-isi="${k.id}">⚡ Isi saldo</button></div></div>`;
    };
    const [a, b] = App.isoRange(addDays(dstr(), -6), dstr());
    const mut = DB.mutasiSaldo.filter((m) => App.inScope(m.outletId, outlet) && m.waktu >= a && m.waktu <= b && (m.dari !== 'cash' || m.ke !== LUAR) && (m.ke !== 'cash' || m.dari !== LUAR)).sort((x, y) => y.waktu.localeCompare(x.waktu)).slice(0, 40);
    el.innerHTML = `<div class="page-head"><div class="ph-ic">💳</div><div><h1>Aset Digital</h1><span class="muted">Rekening bank, e-wallet & server pulsa · ${esc(App.outletName(outlet))}</span></div><span class="grow"></span>${kelola ? '<button class="btn primary" id="a-add">＋ Tambah akun</button>' : ''}</div>
      <div class="grid g4" style="margin-bottom:16px">
        <div class="stat" style="border-top:4px solid #B7791F"><div class="lbl">🛡️ Semua aset digital</div><div class="val">${rp(semua)}</div></div>
        ${grup.map((g) => `<div class="stat" style="border-top:4px solid ${GRUP_ASET[g].warna};background:color-mix(in srgb, ${GRUP_ASET[g].warna} 9%, var(--surface))"><div class="lbl" style="color:${GRUP_ASET[g].warna}">${GRUP_ASET[g].ic} Total ${GRUP_ASET[g].nama}</div><div class="val">${rp(tot(g))}</div></div>`).join('')}
      </div>
      ${grup.map((g) => { const ks = App.kanalAktif().filter((k) => App.grupKanal(k) === g); return ks.length ? `<h3 class="aset-h" style="color:${GRUP_ASET[g].warna}">${GRUP_ASET[g].ic} ${GRUP_ASET[g].nama}</h3><div class="aset-grid">${ks.map(card).join('')}</div>` : ''; }).join('')}
      <div class="card" style="margin-top:16px"><h3>Riwayat isi saldo & pindah dana (7 hari)</h3><div class="tbl-wrap"><table class="t"><thead><tr><th>Waktu</th>${outlet === 'all' ? '<th>Outlet</th>' : ''}<th>Dari</th><th>Ke</th><th class="num">Nominal</th><th class="num">Biaya</th><th>Keterangan</th><th>Oleh</th></tr></thead><tbody>
        ${mut.map((m) => `<tr><td class="small">${fmtTglJam(m.waktu)}</td>${outlet === 'all' ? `<td class="small">${esc(App.outletName(m.outletId).replace('MU Komunika ', ''))}</td>` : ''}<td>${esc(App.kanalNama(m.dari))}</td><td>${esc(App.kanalNama(m.ke))}</td><td class="num">${rp(m.nominal)}</td><td class="num">${m.biaya ? rp(m.biaya) : '-'}</td><td class="small">${esc(m.ket || '')}</td><td class="small">${esc(App.userName(m.userId))}</td></tr>`).join('') || `<tr><td colspan="8" class="muted">Belum ada.</td></tr>`}
      </tbody></table></div><p class="small muted">Saldo dihitung dari tutup kas terakhir + transaksi, pengeluaran & mutasi setelahnya.</p></div>`;
    $$('[data-isi]', el).forEach((bt) => (bt.onclick = () => App.formMutasi(outlet, { dari: 'cash', ke: bt.dataset.isi, title: '⚡ Isi saldo ' + App.kanalNama(bt.dataset.isi), lockKe: true })));
    $$('[data-tarik]', el).forEach((bt) => (bt.onclick = () => App.formMutasi(outlet, { dari: bt.dataset.tarik, ke: 'cash', title: '↗ Tarik dana ' + App.kanalNama(bt.dataset.tarik), lockDari: true })));
    $$('[data-ed]', el).forEach((bt) => (bt.onclick = () => formAkun(DB.kanal.find((k) => k.id === bt.dataset.ed), el, outlet)));
    $$('[data-del]', el).forEach((bt) => (bt.onclick = async () => {
      const k = DB.kanal.find((x) => x.id === bt.dataset.del);
      const dipakai = DB.transaksi.some((t) => [t.kanalMasuk, t.kanalKeluar, t.serverId].includes(k.id));
      if (!(await App.ask(`Hapus akun ${k.nama}?${dipakai ? '\nAkun ini sudah dipakai di transaksi; riwayat tetap tersimpan, tapi saldo tidak tampil lagi.' : ''}`, { ok: 'Hapus', danger: true }))) return;
      DB.kanal = App.kanalAktif().filter((x) => x.id !== k.id); App.log('hapus akun aset', k.nama); App.save(); App.views.aset(el);
    }));
    if ($('#a-add', el)) $('#a-add', el).onclick = () => formAkun(null, el);
  };

  /* Tambah / Edit akun aset digital. Edit: nama, tipe, saldo (koreksi, wajib beri alasan) + pengaturan lanjutan.
     Koreksi saldo dicatat sebagai mutasi dari/ke "luar toko" berketerangan "Koreksi saldo: …" agar tercatat di riwayat & log. */
  function formAkun(k, el, outlet = App.outletId()) {
    const isNew = !k;
    k = k || { id: '', nama: '', tipe: 'bank' };
    const tipeOpt = [['bank', 'Rekening bank'], ['ewallet', 'E-wallet'], ['server', 'Server pulsa'], ['qris', 'QRIS'], ['edc', 'Mesin EDC']];
    /* server pulsa punya pengaturan khusus → tipe tidak bisa ditukar dari / ke server */
    const tipeBoleh = (v) => isNew || (k.tipe === 'server' ? v === 'server' : v !== 'server');
    const outs = App.outletsOf(outlet === 'all' ? 'all' : outlet);
    const saldoDi = (o) => (App.saldoNow(o).saldo[k.id] || 0);
    const lbl = (t) => `<span class="ea-l">${t}</span>`;
    App.modal(isNew ? '＋ TAMBAH AKUN' : '✏️ EDIT AKUN', `<div class="ea">
      <label class="ea-f">${lbl('Nama akun')}<input id="k-n" value="${esc(k.nama)}" placeholder="mis. BNI, LinkAja, Sagara"></label>
      <label class="ea-f">${lbl('Tipe akun')}<select id="k-t">${tipeOpt.filter(([v]) => tipeBoleh(v)).map(([v, n]) => `<option value="${v}" ${k.tipe === v ? 'selected' : ''}>${n.toUpperCase()}</option>`).join('')}</select></label>
      ${isNew ? '' : `${outs.length > 1 ? `<label class="ea-f">${lbl('Outlet yang saldonya dikoreksi')}<select id="k-o">${outs.map((o) => `<option value="${o.id}">${esc(o.nama)}</option>`).join('')}</select></label>` : ''}
      <label class="ea-f">${lbl('Saldo akun (koreksi)')}<input id="k-s" data-money value="${saldoDi(outs[0] ? outs[0].id : outlet)}"></label>
      <label class="ea-f">${lbl('Alasan koreksi saldo')}<textarea id="k-a" rows="2" placeholder="Contoh: Penyesuaian saldo fisik / salah input sebelumnya"></textarea></label>
      <div class="ea-w">*Wajib diisi jika saldo diubah</div>`}
      <details class="ea-adv"${isNew ? ' open' : ''}><summary>Pengaturan lanjutan (biaya admin &amp; no. rekening)</summary><div class="grid g2" style="margin-top:10px">
        <label class="f">Admin bank transfer keluar <span class="hint">otomatis jadi potongan di Kasir</span><input id="k-bt" data-money value="${k.biayaTf || ''}" placeholder="mis. 2.500"></label>
        <label class="f">Potongan uang masuk (tarik tunai / EDC)<input id="k-bm" data-money value="${k.biayaMasuk || ''}" placeholder="0"></label>
        <label class="f" style="grid-column:1/-1">No. rekening / akun (opsional)<input id="k-no" value="${esc(k.noAkun || '')}"></label></div>
        <p class="small muted">Biaya admin server pulsa (per e-wallet &amp; PPOB) diatur di Pengaturan → Biaya admin server.</p></details>
      <button class="ea-save" id="k-save">${isNew ? 'SIMPAN AKUN' : 'SIMPAN PERUBAHAN'}</button></div>`, {
      onMount: (m, close) => {
        m.classList.add('ea-modal');
        App.moneyInputs(m);
        const oSel = () => ($('#k-o', m) ? $('#k-o', m).value : outs[0] ? outs[0].id : outlet);
        if ($('#k-o', m)) $('#k-o', m).onchange = () => { const i = $('#k-s', m); i.value = fmtNum(saldoDi(oSel())); };
        $('#k-save', m).onclick = () => {
          const nama = $('#k-n', m).value.trim();
          if (!nama) return toast('Isi nama akun', 'bad');
          const tipe = $('#k-t', m).value;
          /* koreksi saldo */
          let koreksi = null;
          if (!isNew) {
            const o = oSel(), lama = saldoDi(o), baru = num($('#k-s', m).value), alasan = $('#k-a', m).value.trim();
            if (Math.round(baru) !== Math.round(lama)) {
              if (!alasan) { toast('Isi alasan koreksi saldo', 'bad'); $('#k-a', m).focus(); return; }
              if (!App.saldoNow(o).shift) return toast('Outlet ini belum pernah buka kas laci, saldo belum bisa dikoreksi', 'bad');
              const d = baru - lama;
              koreksi = { o, lama, baru, alasan, m: { id: uid(), outletId: o, userId: App.user().id, waktu: new Date().toISOString(), dari: d > 0 ? LUAR : k.id, ke: d > 0 ? k.id : LUAR, nominal: Math.abs(d), biaya: 0, ket: `Koreksi saldo: ${alasan} (${rp(lama)} → ${rp(baru)})`, koreksi: true } };
            }
          }
          Object.assign(k, { nama, biayaTf: num($('#k-bt', m).value), biayaMasuk: num($('#k-bm', m).value), noAkun: $('#k-no', m).value.trim() });
          if (isNew) {
            k.tipe = tipe; k.usaha = App.usaha();
            if (tipe === 'server') Object.assign(k, { id: 'srv_' + uid(), mode: 'manual', biaya: { ew: {}, ewDefault: 0, sp: 0 }, api: { url: '', member: '', pin: '', password: '', template: '{url}?memberID={member}&pin={pin}&password={password}&product={kode}&dest={tujuan}&refID={ref}', snRegex: 'SN[:= ]+([A-Za-z0-9\\-/]+)', proxy: '' } });
            else k.id = 'k_' + uid();
            const i = DB.kanal.findIndex((x) => x.tipe === 'server');
            if (tipe === 'server' || i < 0) DB.kanal.push(k); else DB.kanal.splice(i, 0, k);
          } else k.tipe = tipe;
          if (koreksi) { DB.mutasiSaldo.push(koreksi.m); App.log('koreksi saldo akun', `${nama} · ${App.outletName(koreksi.o)}: ${rp(koreksi.lama)} → ${rp(koreksi.baru)} · ${koreksi.alasan}`); }
          App.log(isNew ? 'tambah akun aset' : 'edit akun aset', nama); App.save(); close(); App.views.aset(el);
          toast(koreksi ? `Saldo ${nama} dikoreksi menjadi ${rp(koreksi.baru)}` : 'Akun tersimpan', 'good');
        };
      },
    });
  }

  /* =================== INVENTORY =================== */
  let invTab = 'barang', invKat = '', invQ = '', invSt = '';
  App.views.stok = (el) => {
    const outlet = App.outletId();
    const kelola = App.can('stok.kelola'), penuh = App.kelolaPenuh();
    const tabs = [['barang', 'Barang'], ['belanja', 'Daftar Belanja'], ['supplier', 'Supplier'], ['sp', 'Produk SP'], ['mutasi', 'Riwayat Stok']];
    el.innerHTML = `<div class="page-head"><div class="ph-ic">📦</div><div><h1>Inventory</h1><span class="muted">${outlet === 'all' ? 'Stok keseluruhan semua toko' : esc(App.outletName(outlet))}</span></div><span class="grow"></span><div class="chips">${tabs.map(([k, n]) => `<span class="chip ${invTab === k ? 'on' : ''}" data-tab="${k}">${n}</span>`).join('')}</div></div><div id="inv"></div>`;
    $$('[data-tab]', el).forEach((c) => (c.onclick = () => { invTab = c.dataset.tab; App.views.stok(el); }));
    const box = $('#inv', el);
    const outs = App.outletsOf(outlet);
    const totStok = (b) => sum(outs, (o) => Math.max(0, b.stok[o.id] || 0));
    const worst = (b) => { const ss = outs.map((o) => App.stokStatus(b, o.id)); return ss.includes('habis') ? 'habis' : ss.includes('restock') ? 'restock' : 'aman'; };

    if (invTab === 'barang') {
      const all = DB.barang.filter((b) => App.diOutlets(b, outs));
      const list = all.filter((b) => (!invKat || b.kat === invKat) && (!invQ || b.nama.toLowerCase().includes(invQ.toLowerCase()) || String(b.barcode || '').trim().toLowerCase() === invQ.trim().toLowerCase()) && (!invSt || worst(b) === invSt)).sort((x, y) => x.nama.localeCompare(y.nama));
      const nilai = sum(all, (b) => sum(outs, (o) => Math.max(0, b.stok[o.id] || 0) * App.hargaAktif(b, o.id).modal));
      const nRestock = all.filter((b) => worst(b) === 'restock').length, nHabis = all.filter((b) => worst(b) === 'habis').length;
      box.innerHTML = `<div class="grid g4" style="margin-bottom:14px">
          <div class="stat"><div class="lbl">Total jenis barang</div><div class="val">${fmtNum(all.length)} <span class="small muted">varian</span></div></div>
          <div class="stat"><div class="lbl">Total stok ${outlet === 'all' ? 'semua toko' : 'gudang'}</div><div class="val">${fmtNum(sum(all, totStok))} <span class="small muted">pcs</span></div></div>
          <div class="stat"><div class="lbl">Nilai aset stok (modal FIFO)</div><div class="val">${rp(nilai)}</div></div>
          <div class="stat"><div class="lbl">Perlu tindakan</div><div class="val"><span class="st-txt-restock">${nRestock} restock</span> · <span class="st-txt-habis">${nHabis} habis</span></div></div></div>
        <div class="card"><div class="row" style="margin-bottom:10px;flex-wrap:wrap">
          <input id="iq" placeholder="Cari nama produk / scan barcode…" value="${esc(invQ)}" style="flex:1;min-width:180px">
          <select id="ik"><option value="">Semua kategori</option>${App.katBarang().map((k) => `<option value="${k.id}" ${invKat === k.id ? 'selected' : ''}>${esc(k.nama)}</option>`).join('')}</select>
          <select id="is"><option value="">Semua status</option><option value="restock" ${invSt === 'restock' ? 'selected' : ''}>Restock</option><option value="habis" ${invSt === 'habis' ? 'selected' : ''}>Habis</option><option value="aman" ${invSt === 'aman' ? 'selected' : ''}>Aman</option></select>
          <button class="btn" id="b-laris" title="Produk terlaris & tidak laris">📊 Produk laris</button>
          <button class="btn btn-maron" id="b-pdf">🖨️ Cetak PDF stok</button>
          ${App.user().role === 'owner' ? '<button class="btn" id="b-sama" title="Samakan stok satu toko dengan file stock opname (PDF / CSV)">📥 Samakan stok</button>' : ''}${penuh ? '<button class="btn" id="b-kat">🏷️ Kategori</button>' : ''}${kelola ? '<a class="btn" href="#pembelian">🛍️ Pembelian stok</a><button class="btn primary" id="b-add">＋ Produk baru</button>' : ''}</div>
        <div class="tbl-wrap"><table class="t"><thead><tr><th>Nama produk</th><th>Kategori</th><th class="num">Modal</th><th class="num">Jual</th>${outs.map((o) => `<th class="num">Stok ${esc(shortOutlet(o))}</th>`).join('')}${outs.length > 1 ? '<th class="num">Total</th>' : ''}<th class="num">Min</th><th>Status</th>${kelola ? '<th></th>' : ''}</tr></thead><tbody>
        ${list.map((b) => {
          const o1 = outs.length === 1 ? outs[0].id : null;
          const has = outs.filter((o) => App.diOutlet(b, o.id)).map((o) => App.hargaAktif(b, o.id));
          const ha = o1 ? App.hargaAktif(b, o1) : has[0] || { modal: b.hargaBeli, jual: b.hargaJual };
          /* semua toko: harga berbeda antar toko ditulis sebagai rentang */
          const rentang = (k) => { const v = has.map((h) => h[k]), a = Math.min(...v), z = Math.max(...v); return v.length < 2 || a === z ? fmtNum(ha[k]) : `${fmtNum(a)} – ${fmtNum(z)}`; };
          const ind = App.indukKeteng(b);
          const w = worst(b);
          return `<tr><td><div class="bc-row">${kelola ? `<button type="button" class="bc-btn ${b.barcode ? 'on' : ''}" data-bc="${b.id}" title="${b.barcode ? 'Barcode ' + esc(b.barcode) + ' — klik untuk ganti' : 'Belum ada barcode — klik lalu scan'}">${App.ic('barcode', 16)}</button>` : ''}<div><b>${esc(b.nama)}</b>${b.barcode ? `<div class="bc-kode">${esc(b.barcode)}</div>` : ''}</div></div>${ind ? `<div class="small muted">keteng dari ${esc(ind.nama)} · ${b.isi > 0 ? 'isi ' + b.isi : '<span class="st-txt-restock">isi belum diisi</span>'}</div>` : ''}${b.blank ? ' <span class="badge">blank</span>' : ''}${ha.lapis > 1 ? ' <span class="badge" title="Ada beberapa harga modal (FIFO)">FIFO ×' + ha.lapis + '</span>' : ''}</td>
            <td><span class="badge" style="background:${katWarna(b.kat)}22;color:${katWarna(b.kat)}">${esc(katNama(b.kat))}</span>${b.sparepart ? ' <span class="badge">sparepart</span>' : ''}</td>
            <td class="num">${rentang('modal')}</td><td class="num">${b.sparepart ? '-' : rentang('jual')}</td>
            ${outs.map((o) => { const s = App.stokStatus(b, o.id); return `<td class="num"><span class="${s === 'habis' ? 'st-txt-habis' : s === 'restock' ? 'st-txt-restock' : ''}">${b.stok[o.id] || 0}</span></td>`; }).join('')}
            ${outs.length > 1 ? `<td class="num"><b>${totStok(b)}</b></td>` : ''}
            <td class="num">${b.min}</td>
            <td>${w === 'habis' ? '<span class="badge st-habis">HABIS</span>' : w === 'restock' ? '<span class="badge st-restock">RESTOCK</span>' : '<span class="badge good">Aman</span>'}</td>
            ${kelola ? `<td><div class="row"><button class="btn sm" data-rs="${b.id}">+ Stok</button><button class="btn sm" data-op="${b.id}">Opname</button><button class="btn sm" data-ed="${b.id}">Edit</button></div></td>` : ''}</tr>`;
        }).join('') || `<tr><td colspan="12" class="muted">Tidak ada barang untuk filter ini.</td></tr>`}
        </tbody></table></div><p class="small muted">Status: <span class="badge st-restock">RESTOCK</span> stok ≤ minimum · <span class="badge st-habis">HABIS</span> stok 0. Harga jual tetap sampai diubah lewat Edit / + Stok di toko itu. Harga modal mengikuti FIFO (stok masuk paling lama dijual duluan).</p></div>`;
      $('#iq', box).oninput = (e) => { invQ = e.target.value; const p = e.target.selectionStart; App.views.stok(el); const i = $('#iq', el); i.focus(); i.setSelectionRange(p, p); };
      /* scan barcode di Inventory: barang terdaftar → ditampilkan; belum terdaftar → pilih barangnya untuk disimpan */
      const scanInv = (code) => {
        const o1 = outs.length === 1 ? outs[0].id : 'all';
        const tampil = (b) => { invQ = b.barcode || code; invKat = ''; invSt = ''; App.views.stok(el); };
        const b = App.cariBarcode(code, o1);
        if (b) return tampil(b);
        if (kelola) App.pilihBarangBarcode(code, o1, tampil); else toast('Barcode ' + code + ' belum terdaftar', 'bad');
      };
      $('#iq', box).onkeydown = (e) => { if (e.key !== 'Enter') return; const v = e.target.value.trim(); if (/^\S{4,}$/.test(v) && /\d/.test(v) && !all.some((b) => b.nama.toLowerCase().includes(v.toLowerCase()))) { e.preventDefault(); scanInv(v); } };
      App.pasangScanner('stok', (code) => { if (location.hash.replace('#', '').split('?')[0] !== 'stok' || invTab !== 'barang' || !$('#iq')) return false; scanInv(code); return true; });
      $('#b-pdf', box).onclick = () => App.cetakStok({ kat: invKat, status: invSt });
      $('#b-laris', box).onclick = () => bukaLaris(all, outs, outlet);
      if ($('#b-sama', box)) $('#b-sama', box).onclick = () => samakanStok(outlet, el);
      $('#ik', box).onchange = (e) => { invKat = e.target.value; App.views.stok(el); };
      $('#is', box).onchange = (e) => { invSt = e.target.value; App.views.stok(el); };
      if (kelola) {
        $('#b-add', box).onclick = () => formBarang(null, el);
        $$('[data-bc]', box).forEach((x) => (x.onclick = () => App.formBarcode(DB.barang.find((y) => y.id === x.dataset.bc), () => App.views.stok(el))));
        if (penuh) $('#b-kat', box).onclick = () => formKategori(el);
        $$('[data-ed]', box).forEach((b) => (b.onclick = () => formBarang(DB.barang.find((x) => x.id === b.dataset.ed), el)));
        $$('[data-rs]', box).forEach((b) => (b.onclick = () => formStok(DB.barang.find((x) => x.id === b.dataset.rs), 'restock', el)));
        $$('[data-op]', box).forEach((b) => (b.onclick = () => formStok(DB.barang.find((x) => x.id === b.dataset.op), 'opname', el)));
      }
    }

    if (invTab === 'belanja') {
      const rows = [];
      DB.barang.forEach((b) => { if (b.induk) return; outs.forEach((o) => { if (!App.diOutlet(b, o.id)) return; const st = b.stok[o.id] || 0; if (st <= b.min) { const q = Math.max(b.min * 2 - st, 1); const md = App.hargaAktif(b, o.id).modal; rows.push({ b, o, st, q, md, tot: q * md }); } }); });
      box.innerHTML = `<div class="card"><div class="card-head"><h3>Barang yang perlu dibeli (stok ≤ minimum)</h3><div class="row"><button class="btn" id="b-csv">⬇️ Ekspor</button>${kelola ? '<a class="btn primary" href="#pembelian">🛍️ Buat pembelian</a>' : ''}</div></div>
        <div class="tbl-wrap"><table class="t"><thead><tr><th>Outlet</th><th>Barang</th><th>Kategori</th><th class="num">Stok</th><th>Status</th><th class="num">Saran beli</th><th class="num">Harga modal</th><th class="num">Subtotal</th></tr></thead><tbody>
        ${rows.map((r) => `<tr><td>${esc(shortOutlet(r.o))}</td><td>${esc(r.b.nama)}</td><td>${esc(katNama(r.b.kat))}</td><td class="num">${r.st}</td><td>${App.stokBadge(r.b, r.o.id)}</td><td class="num">${r.q}</td><td class="num">${fmtNum(r.md)}</td><td class="num">${fmtNum(r.tot)}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Semua stok aman.</td></tr>'}
        </tbody><tfoot><tr><td colspan="7">Total belanja</td><td class="num">${rp(sum(rows, (r) => r.tot))}</td></tr></tfoot></table></div></div>`;
      $('#b-csv', box).onclick = () => App.csv('daftar-belanja.csv', [['Outlet', 'Barang', 'Kategori', 'Stok', 'Saran beli', 'Harga modal', 'Subtotal'], ...rows.map((r) => [r.o.nama, r.b.nama, katNama(r.b.kat), r.st, r.q, r.md, r.tot])]);
    }

    if (invTab === 'supplier') renderSupplier(box, kelola, () => App.views.stok(el));

    if (invTab === 'sp') {
      box.innerHTML = `<div class="card"><div class="card-head"><h3>Produk SP (pulsa, paket, token, tagihan, voucher game)</h3>${penuh ? '<button class="btn primary" id="sp-add">+ Produk</button>' : ''}</div>
        <div class="tbl-wrap"><table class="t"><thead><tr><th>Jenis</th><th>Produk</th><th>Kode</th><th>Server</th><th class="num">Modal</th><th class="num">Jual / Admin</th><th class="num">Laba</th><th>Aktif</th>${penuh ? '<th></th>' : ''}</tr></thead><tbody>
        ${DB.produkSP.map((p) => `<tr><td>${esc(p.jenis)}</td><td>${esc(p.nama)}</td><td class="small">${esc(p.kode)}</td><td>${esc(App.kanalNama(p.serverId))}</td><td class="num">${fmtNum(p.modal)}</td><td class="num">${fmtNum(p.jual)}</td><td class="num">${fmtNum(p.jual - p.modal)}</td><td>${p.aktif !== false ? '✓' : '—'}</td>${penuh ? `<td><button class="btn sm" data-e="${p.id}">Edit</button></td>` : ''}</tr>`).join('')}
        </tbody></table></div></div>`;
      if (penuh) { $('#sp-add', box).onclick = () => formSP(null, el); $$('[data-e]', box).forEach((b) => (b.onclick = () => formSP(DB.produkSP.find((x) => x.id === b.dataset.e), el))); }
    }

    if (invTab === 'mutasi') {
      const list = DB.mutasiStok.filter((m) => App.inScope(m.outletId, outlet)).slice(-300).reverse();
      box.innerHTML = `<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Waktu</th><th>Outlet</th><th>Barang</th><th class="num">Qty</th><th class="num">Modal</th><th>Sumber</th><th>Ref / Ket</th><th>Oleh</th></tr></thead><tbody>
        ${list.map((m) => `<tr><td>${fmtTglJam(m.waktu)}</td><td>${esc(App.outletName(m.outletId).replace('MU Komunika ', ''))}</td><td>${esc((DB.barang.find((b) => b.id === m.barangId) || {}).nama || '-')}</td><td class="num"><span class="badge ${m.qty < 0 ? 'bad' : 'good'}">${m.qty > 0 ? '+' : ''}${m.qty}</span></td><td class="num">${m.modal != null ? fmtNum(m.modal) : ''}</td><td>${esc(m.sumber)}</td><td class="small">${esc([m.ref, m.ket].filter(Boolean).join(' · '))}</td><td class="small">${esc(App.userName(m.userId))}</td></tr>`).join('') || '<tr><td colspan="8" class="muted">Belum ada mutasi.</td></tr>'}
        </tbody></table></div></div>`;
    }
  };

  /* PRODUK TERLARIS & TIDAK LARIS — satu tombol di Produk & Stok, isi di jendela sendiri */
  let larD1 = addDays(dstr(), -29), larD2 = dstr(), larTab = 'top';
  function bukaLaris(all, outs, outlet) {
    const tglD = (d) => fmtTgl(d + 'T12:00:00');
    const preset = [['7', '7 hari'], ['30', '30 hari'], ['bln', 'Bulan ini'], ['blnlalu', 'Bulan lalu']];
    const rangeOf = (k) => { const t = dstr(); if (k === 'bln') return [t.slice(0, 8) + '01', t]; if (k === 'blnlalu') { const a = addDays(t.slice(0, 8) + '01', -1); return [a.slice(0, 8) + '01', a]; } return [addDays(t, 1 - +k), t]; };
    const stokOf = (b) => sum(outs, (o) => Math.max(0, b.stok[o.id] || 0));
    const nilaiOf = (b) => sum(outs, (o) => Math.max(0, b.stok[o.id] || 0) * App.hargaAktif(b, o.id).modal);
    const hitung = () => {
      if (larD1 > larD2) [larD1, larD2] = [larD2, larD1];
      const [ta, tb] = App.isoRange(larD1, larD2);
      const q = {}, om = {};
      App.trxIn(ta, tb, outlet).forEach((t) => (t.items || []).forEach((i) => {
        if (!i.barangId || (i.ppob && !i.custom)) return; /* transaksi batal sudah tidak ikut */
        q[i.barangId] = (q[i.barangId] || 0) + (+i.qty || 0);
        om[i.barangId] = (om[i.barangId] || 0) + (+i.harga || 0) * (+i.qty || 0) - (+i.diskon || 0);
      }));
      const top = all.filter((b) => (q[b.id] || 0) > 0).sort((x, y) => q[y.id] - q[x.id] || (om[y.id] || 0) - (om[x.id] || 0));
      const slow = all.filter((b) => !(q[b.id] > 0)).sort((x, y) => nilaiOf(y) - nilaiOf(x) || x.nama.localeCompare(y.nama));
      return { q, om, top, slow };
    };
    const draw = (m) => {
      const { q, om, top, slow } = hitung();
      const per = `${tglD(larD1)} – ${tglD(larD2)}`;
      const isTop = larTab === 'top';
      $('.modal-b', m).innerHTML = `<div class="lr-bar">
          <div class="seg">${preset.map(([k, n]) => { const [a, z] = rangeOf(k); return `<button type="button" class="${larD1 === a && larD2 === z ? 'on' : ''}" data-pr="${k}">${n}</button>`; }).join('')}</div>
          <div class="lr-tgl"><input type="date" id="lr-d1" value="${larD1}" max="${dstr()}"><span class="muted">s/d</span><input type="date" id="lr-d2" value="${larD2}" max="${dstr()}"></div></div>
        <div class="lr-tabs"><button type="button" class="lr-tab ${isTop ? 'on top' : ''}" data-tb="top">🔥 Terlaris <b>${top.length}</b></button><button type="button" class="lr-tab ${!isTop ? 'on slow' : ''}" data-tb="slow">🐢 Tidak laris <b>${slow.length}</b></button></div>
        <p class="small muted" style="margin:8px 0">${isTop ? `Diurutkan dari jumlah terjual terbanyak · ${per}` : `Tidak terjual sama sekali · ${per} · nilai stok mengendap <b>${rp(sum(slow, nilaiOf))}</b>`}</p>
        <div class="tbl-wrap lr-wrap"><table class="t"><thead>${isTop
          ? '<tr><th>#</th><th>Produk</th><th class="num">Terjual</th><th class="num">Omset</th><th class="num">Stok</th></tr>'
          : '<tr><th>Produk</th><th>Kategori</th><th class="num">Stok</th><th class="num">Nilai stok</th></tr>'}</thead><tbody>
        ${isTop
          ? top.map((b, i) => `<tr><td><span class="lr-no ${i < 3 ? 'p' + (i + 1) : ''}">${i + 1}</span></td><td><b>${esc(b.nama)}</b><div class="small muted">${esc(katNama(b.kat))}</div></td><td class="num"><b>${fmtNum(q[b.id])}</b></td><td class="num">${fmtNum(om[b.id] || 0)}</td><td class="num">${fmtNum(stokOf(b))}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">Belum ada penjualan barang di periode ini.</td></tr>'
          : slow.map((b) => `<tr><td><b>${esc(b.nama)}</b></td><td>${esc(katNama(b.kat))}</td><td class="num">${fmtNum(stokOf(b))}</td><td class="num">${fmtNum(nilaiOf(b))}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Semua produk terjual di periode ini. 👍</td></tr>'}
        </tbody></table></div>
        <div class="row" style="margin-top:10px"><span class="small muted grow">Transaksi yang dibatalkan tidak dihitung.</span><button type="button" class="btn sm" id="lr-csv">⬇️ Ekspor</button></div>`;
      $$('[data-pr]', m).forEach((x) => (x.onclick = () => { [larD1, larD2] = rangeOf(x.dataset.pr); draw(m); }));
      $$('[data-tb]', m).forEach((x) => (x.onclick = () => { larTab = x.dataset.tb; draw(m); }));
      $('#lr-d1', m).onchange = (e) => { if (e.target.value) { larD1 = e.target.value; draw(m); } };
      $('#lr-d2', m).onchange = (e) => { if (e.target.value) { larD2 = e.target.value; draw(m); } };
      $('#lr-csv', m).onclick = () => isTop
        ? App.csv(`produk-terlaris-${larD1}_${larD2}.csv`, [['Peringkat', 'Produk', 'Kategori', 'Terjual', 'Omset', 'Stok'], ...top.map((b, i) => [i + 1, b.nama, katNama(b.kat), q[b.id], om[b.id] || 0, stokOf(b)])])
        : App.csv(`produk-tidak-laris-${larD1}_${larD2}.csv`, [['Produk', 'Kategori', 'Stok', 'Nilai stok'], ...slow.map((b) => [b.nama, katNama(b.kat), stokOf(b), nilaiOf(b)])]);
    };
    App.modal('📊 Produk terlaris & tidak laris', '', { wide: true, onMount: (m) => draw(m) });
  }

  /* SAMAKAN STOK DARI FILE — owner. Stok satu toko disetel sama dengan file (PDF Lembar Cek Stok / CSV);
     stok toko lain tidak disentuh. Pratinjau dulu, baru diterapkan. */
  function samakanStok(outlet, el) {
    const S = { o: outlet !== 'all' ? outlet : '', items: null, file: '', nol: true, baru: true };
    const opsi = () => ({ nolkanSisanya: S.nol, buatBaru: S.baru, angkaSama: true });
    App.modal('📥 Samakan stok dengan file', `<div id="ss-b"></div>`, {
      wide: true,
      onMount: (m, close) => {
        const draw = () => {
          const rep = S.items && S.o ? App.sinkronStok(S.o, S.items, { ...opsi(), uji: true }) : null;
          const nm = S.o ? App.outletName(S.o) : '';
          const ubah = rep ? rep.ubah.sort((a, b) => a.nama.localeCompare(b.nama)) : [];
          $('#ss-b', m).innerHTML = `<p class="small muted" style="margin-top:0">Stok toko yang dipilih disetel <b>sama persis</b> dengan file. Stok toko lain tidak berubah. Setiap perubahan dicatat di Riwayat Stok.</p>
            <div class="grid g2">
              <label class="f">Toko<select id="ss-o"><option value="">— pilih toko —</option>${DB.outlets.map((o) => `<option value="${o.id}" ${S.o === o.id ? 'selected' : ''}>${esc(o.nama)}</option>`).join('')}</select></label>
              <label class="f">File stok (PDF Lembar Cek Stok / CSV)<input type="file" id="ss-f" accept=".pdf,.csv,.txt,application/pdf,text/csv"></label></div>
            <label class="row small" style="gap:6px;margin-top:8px"><input type="checkbox" id="ss-nol" ${S.nol ? 'checked' : ''}> Produk di toko ini yang <b>tidak ada di file</b> dijadikan 0</label>
            <label class="row small" style="gap:6px"><input type="checkbox" id="ss-baru" ${S.baru ? 'checked' : ''}> Produk di file yang belum ada di katalog <b>dibuat baru</b> (khusus toko ini)</label>
            <div id="ss-msg" class="small" style="margin-top:8px">${S.file ? `📄 ${esc(S.file)} · <b>${S.items.length}</b> baris · total <b>${fmtNum(sum(S.items, (i) => Math.max(0, i.stok || 0)))}</b> pcs` : ''}</div>
            ${rep ? `<div class="grid g4" style="margin:10px 0">
                <div class="stat"><div class="lbl">Cocok</div><div class="val">${fmtNum(rep.cocokBarcode + rep.cocokNama)}</div></div>
                <div class="stat"><div class="lbl">Nama mirip</div><div class="val">${fmtNum(rep.cocokMirip.length)}</div></div>
                <div class="stat"><div class="lbl">${S.baru ? 'Produk baru' : 'Tidak dikenal'}</div><div class="val">${fmtNum(S.baru ? rep.dibuat.length : rep.tidakDikenal.length)}</div></div>
                <div class="stat"><div class="lbl">Stok berubah</div><div class="val">${fmtNum(ubah.length)}</div></div></div>
              ${rep.stokTakTerbaca.length ? `<div class="alert warn">⚠️ <div>Stok tidak terbaca (dilewati): ${esc(rep.stokTakTerbaca.join(', '))}</div></div>` : ''}
              ${!S.baru && rep.tidakDikenal.length ? `<div class="alert warn">⚠️ <div><b>Tidak ditemukan di katalog (dilewati):</b> ${esc(rep.tidakDikenal.join(', '))}</div></div>` : ''}
              ${rep.cocokMirip.length ? `<details style="margin:6px 0"><summary class="small"><b>${rep.cocokMirip.length}</b> nama dicocokkan karena mirip — periksa</summary><div class="small" style="max-height:160px;overflow:auto">${rep.cocokMirip.map((x) => `<div>${esc(x)}</div>`).join('')}</div></details>` : ''}
              ${S.baru && rep.dibuat.length ? `<details style="margin:6px 0"><summary class="small"><b>${rep.dibuat.length}</b> produk baru akan dibuat</summary><div class="small" style="max-height:160px;overflow:auto">${rep.dibuat.map((x) => `<div>${esc(x)}</div>`).join('')}</div></details>` : ''}
              <div class="tbl-wrap" style="max-height:40vh;overflow:auto"><table class="t"><thead><tr><th>Produk</th><th class="num">Stok ${esc(shortOutlet(DB.outlets.find((o) => o.id === S.o) || {}))} sekarang</th><th class="num">Jadi</th><th class="num">Selisih</th></tr></thead><tbody>
                ${ubah.map((u) => `<tr><td>${esc(u.nama)}${u.baruDibuat ? ' <span class="badge">baru</span>' : ''}${u.luar ? ' <span class="badge" title="Tidak ada di file">tidak di file</span>' : ''}</td><td class="num">${fmtNum(u.lama)}</td><td class="num"><b>${fmtNum(u.baru)}</b></td><td class="num"><span class="badge ${u.baru - u.lama < 0 ? 'bad' : 'good'}">${u.baru - u.lama > 0 ? '+' : ''}${fmtNum(u.baru - u.lama)}</span></td></tr>`).join('') || '<tr><td colspan="4" class="muted">Stok sudah sama dengan file. Tidak ada yang perlu diubah.</td></tr>'}
              </tbody></table></div>
              <div class="row" style="margin-top:12px"><span class="small muted grow">Total stok ${esc(nm)} setelah disamakan: <b>${fmtNum(rep.totalFile)}</b> pcs</span><button class="btn" id="ss-x">Batal</button><button class="btn primary" id="ss-go" ${ubah.length || rep.dibuat.length ? '' : 'disabled'}>Terapkan ke ${esc(nm)}</button></div>` : ''}`;
          $('#ss-o', m).onchange = (e) => { S.o = e.target.value; draw(); };
          $('#ss-nol', m).onchange = (e) => { S.nol = e.target.checked; draw(); };
          $('#ss-baru', m).onchange = (e) => { S.baru = e.target.checked; draw(); };
          $('#ss-f', m).onchange = async (e) => {
            const f = e.target.files[0]; if (!f) return;
            $('#ss-msg', m).textContent = '⏳ Membaca file…';
            try {
              const items = await App.bacaFileStok(f);
              if (!items.length) throw new Error('Tidak ada baris stok yang terbaca dari file ini.');
              S.items = items; S.file = f.name; draw();
            } catch (x) { $('#ss-msg', m).innerHTML = `<span class="st-txt-habis">❌ ${esc(x.message || x)}</span>`; }
          };
          if ($('#ss-x', m)) $('#ss-x', m).onclick = close;
          if ($('#ss-go', m)) $('#ss-go', m).onclick = () => {
            if (!confirm(`Samakan stok ${nm} dengan file ${S.file}?\n${ubah.length} produk berubah. Stok toko lain tidak disentuh.`)) return;
            const r = App.sinkronStok(S.o, S.items, opsi());
            close(); App.views.stok(el);
            toast(`Stok ${nm} sudah disamakan: ${r.ubah.length} produk berubah, total ${fmtNum(r.totalStok)} pcs`, 'good');
          };
        };
        draw();
      },
    });
  }

  /* kategori custom */
  function formKategori(el) {
    const draw = (m) => {
      $('#kc-list', m).innerHTML = App.katBarang().map((k) => { const n = DB.barang.filter((b) => b.kat === k.id).length; return `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--border)"><span class="dot" style="background:${k.warna}"></span><b class="grow">${esc(k.nama)}</b><span class="small muted">${n} barang</span>${k.custom ? `<button class="btn sm danger" data-rm="${k.id}" ${n ? 'disabled title="Masih dipakai barang"' : ''}>Hapus</button>` : '<span class="badge">bawaan</span>'}</div>`; }).join('');
      $$('[data-rm]', m).forEach((b) => (b.onclick = () => { DB.settings.katCustom = DB.settings.katCustom.filter((k) => k.id !== b.dataset.rm); const i = KATEGORI.findIndex((k) => k.id === b.dataset.rm); if (i >= 0) KATEGORI.splice(i, 1); App.save(); draw(m); }));
    };
    App.modal('🏷️ Kategori barang', `<div id="kc-list"></div><h3 style="margin-top:14px">Tambah kategori</h3><div class="row"><input id="kc-n" placeholder="mis. Aksesoris Motor" style="flex:1"><input id="kc-w" type="color" value="#0E7490" style="width:52px;padding:2px"><button class="btn primary" id="kc-add">Tambah</button></div>`, {
      onMount: (m, close) => {
        draw(m);
        $('#kc-add', m).onclick = () => { const k = App.addKategori($('#kc-n', m).value, $('#kc-w', m).value); if (k) { $('#kc-n', m).value = ''; draw(m); } };
        const obs = new MutationObserver(() => { if (!m.isConnected) { obs.disconnect(); App.views.stok(el); } });
        obs.observe($('#modal-root'), { childList: true });
      },
    });
  }
  App.addKategori = (nama, warna = '#0E7490') => {
    nama = String(nama || '').trim();
    if (!nama) { toast('Isi nama kategori', 'bad'); return null; }
    const ada = KATEGORI.find((k) => k.nama.toLowerCase() === nama.toLowerCase());
    if (ada) return ada;
    const k = { id: 'kc_' + nama.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 20) + '_' + uid().slice(-3), nama, warna };
    DB.settings.katCustom.push(k); App.syncKategori(); App.log('kategori baru', nama); App.save();
    return KATEGORI.find((x) => x.id === k.id);
  };

  function formBarang(b, el, onSaved) {
    const isNew = !b;
    b = b || { id: uid(), kat: invKat || 'acc', nama: '', hargaBeli: 0, hargaJual: 0, stok: {}, min: 3 };
    const curO = App.outletId(), satu = curO && curO !== 'all' ? curO : null; /* sedang membuka satu toko → perubahan hanya untuk toko itu */
    let ket = App.ketengDari(b, curO); /* keteng turunan (untuk rokok bungkus) */
    const he = isNew ? { modal: b.hargaBeli, jual: b.hargaJual } : App.hargaEdit(b); /* harga yang sedang dipakai Kasir */
    const heK = ket ? App.hargaEdit(ket) : null;
    const tokoB = satu || isNew ? App.outletsOf(curO) : DB.outlets.filter((o) => App.diOutlet(b, o.id));
    const rokokBks = DB.barang.filter((x) => x.kat === 'rokok' && x.id !== b.id && (x.id === b.induk || App.diOutlets(x, tokoB))).sort((x, y) => x.nama.localeCompare(y.nama)); /* hanya rokok bungkus dari toko yang sama */
    const tokoBks = (r) => (satu ? '' : ' — ' + DB.outlets.filter((o) => App.diOutlet(r, o.id)).map((o) => o.nama.replace('MU Komunika ', '')).join(', '));
    const isiOk = (v) => v === '' || (Number.isInteger(+v) && +v >= 1 && +v <= 100);
    const katOpts = (v) => App.katBarang().map((k) => `<option value="${k.id}" ${v === k.id ? 'selected' : ''}>${esc(k.nama)}${k.id === 'service' ? ' (sparepart)' : ''}</option>`).join('') + '<option value="__new">＋ Kategori baru…</option>';
    App.modal(isNew ? 'Produk baru' : 'Edit produk', `<div class="grid g2">
      <label class="f" style="grid-column:1/-1">Nama<input id="b-nama" value="${esc(b.nama)}"></label>
      <label class="f" style="grid-column:1/-1"><span class="row" style="gap:6px">${App.ic('barcode', 15)} Barcode <span class="small muted">(arahkan mesin scan ke barang)</span></span><input id="b-bc" value="${esc(b.barcode || '')}" placeholder="Klik di sini lalu scan barcode…" autocomplete="off"></label>
      <label class="f">Kategori<select id="b-kat">${katOpts(b.kat)}</select></label>
      <label class="f">Stok minimum (batas restock)<input id="b-min" type="number" value="${b.min}"></label>
      <label class="f">Harga modal<input id="b-beli" data-money value="${he.modal}"></label>
      <label class="f">Harga jual<input id="b-jual" data-money value="${he.jual}"></label>
      ${(() => { if (isNew) return ''; const hs = App.outletsOf(curO).filter((o) => App.diOutlet(b, o.id)).map((o) => ({ o, h: App.hargaAktif(b, o.id) })); return hs.some((x) => x.h.modal !== he.modal || x.h.jual !== he.jual) ? `<p class="small muted" style="grid-column:1/-1;margin:0">Harga di Kasir sekarang: ${hs.map((x) => `${esc(x.o.nama.replace('MU Komunika ', ''))} modal ${fmtNum(x.h.modal)} / jual ${fmtNum(x.h.jual)}`).join(' · ')}. Bila harga di atas diubah, semua toko ini memakai harga baru.</p>` : ''; })()}
      ${satu ? `<p class="small muted" style="grid-column:1/-1;margin:0">Berlaku untuk <b>${esc(App.outletName(satu))}</b> saja. Nama, kategori, dan harga di toko lain tidak ikut berubah.</p>` : `<div class="f" style="grid-column:1/-1">Dijual di toko<div class="row" style="flex-wrap:wrap;gap:14px;margin-top:4px">${App.outletsOf('all').map((o) => { const cur = App.outletId(); const on = isNew ? (!cur || cur === 'all' || cur === o.id) : App.diOutlet(b, o.id); return `<label class="row"><input type="checkbox" data-mo="${o.id}" ${on ? 'checked' : ''}> ${esc(o.nama)}</label>`; }).join('')}</div><span class="small muted">Barang hanya tampil di Kasir & Inventory toko yang dicentang.</span></div>`}
      ${isNew ? App.outletsOf(curO).map((o) => `<label class="f">Stok awal ${esc(o.nama)}<input type="number" data-o="${o.id}" value="0"></label>`).join('') : ''}
      <div id="x-rokok" style="grid-column:1/-1"></div></div>
      ${!isNew ? '<p class="small muted">Harga jual langsung berlaku di Kasir dan tetap sampai diubah lagi. Modal stok masuk berikutnya lewat Pembelian dihitung sendiri (FIFO).</p>' : ''}`, {
      foot: `${!isNew && App.kelolaPenuh() ? '<button class="btn danger" id="b-del">Hapus</button>' : ''}<button class="btn primary" id="b-save">Simpan</button>`,
      onMount: (m, close) => {
        App.moneyInputs(m);
        const extra = () => {
          const kat = $('#b-kat', m).value;
          const x = $('#x-rokok', m);
          if (kat === 'rokok') x.innerHTML = `<div class="src-box" style="margin-top:4px"><label class="row"><input type="checkbox" id="r-k" ${ket ? 'checked' : ''}> <b>Bisa dijual keteng (per batang)</b></label>
            <div class="grid g3" style="margin-top:8px"><label class="f">Isi per bungkus<input id="r-isi" type="number" min="1" step="1" inputmode="numeric" placeholder="Isi sendiri, mis. 12" value="${(ket && ket.isi) || ''}"></label>
            <label class="f">Harga jual per batang<input id="r-j" data-money value="${heK ? heK.jual : ''}"></label><div class="small muted" style="align-self:end">Bila stok keteng habis, kasir otomatis membuka 1 bungkus dari stok rokok ini.</div></div></div>`;
          else if (kat === 'keteng') x.innerHTML = `<div class="src-box" style="margin-top:4px"><div class="grid g2"><label class="f">Rokok bungkus induk<select id="k-ind"><option value="">— tanpa induk —</option>${rokokBks.map((r) => `<option value="${r.id}" ${b.induk === r.id ? 'selected' : ''}>${esc(r.nama + tokoBks(r))}</option>`).join('')}</select></label>
            <label class="f">Isi per bungkus<input id="k-isi" type="number" min="1" step="1" inputmode="numeric" placeholder="Isi sendiri, mis. 12" value="${b.isi || ''}"></label></div><p class="small muted" style="margin:6px 0 0">Selama isi per bungkus kosong, rokok bungkus tidak dibuka otomatis di Kasir.</p></div>`;
          else if (kat === 'voucher') x.innerHTML = `<label class="row" style="margin-top:4px"><input type="checkbox" id="v-bl" ${b.blank ? 'checked' : ''}> <b>Voucher blank</b> <span class="small muted">— bahan voucher custom di Kasir → Voucher</span></label>`;
          else x.innerHTML = '';
          App.moneyInputs(x);
        };
        extra();
        $('#b-kat', m).onchange = async (e) => {
          if (e.target.value === '__new') {
            const nama = await App.askText('Kategori baru', 'Nama kategori');
            const k = nama ? App.addKategori(nama) : null;
            e.target.innerHTML = katOpts(k ? k.id : b.kat);
          }
          extra();
        };
        $('#b-save', m).onclick = () => {
          const nama = $('#b-nama', m).value.trim(); if (!nama) return toast('Isi nama', 'bad');
          const kat = $('#b-kat', m).value; if (kat === '__new') return toast('Pilih kategori', 'bad');
          const bc = $('#b-bc', m).value.trim();
          if (bc) { const lain = App.bcBentrok(b, bc); if (lain) return toast('Barcode sudah dipakai ' + lain.nama, 'bad'); b.barcode = bc; } else delete b.barcode;
          const beli = num($('#b-beli', m).value), jual = num($('#b-jual', m).value);
          const rk0 = $('#r-k', m); if (kat === 'rokok' && rk0 && rk0.checked && !num($('#r-j', m).value)) return toast('Isi harga jual per batang', 'bad');
          const isiF = $(kat === 'keteng' ? '#k-isi' : '#r-isi', m); if (isiF && !(kat === 'rokok' && !rk0.checked)) { if (!isiOk(isiF.value.trim()) || (isiF.validity && isiF.validity.badInput)) return toast('Isi per bungkus harus angka bulat', 'bad'); if (kat === 'rokok' && !ket && !isiF.value) return toast('Isi jumlah batang per bungkus', 'bad'); }
          const indBaru = kat === 'keteng' ? DB.barang.find((x) => x.id === $('#k-ind', m).value) : null;
          /* induk diganti di satu toko, padahal keteng ini juga dijual di toko yang tidak punya rokok bungkus itu */
          const bedaInduk = kat === 'keteng' && (indBaru ? indBaru.id : '') !== (b.induk || '') && !(indBaru && DB.outlets.every((o) => !App.diOutlet(b, o.id) || App.diOutlet(indBaru, o.id)));
          if (bedaInduk && indBaru && !satu && !isNew) return toast("Rokok bungkus itu tidak ada di semua toko keteng ini. Pilih satu toko dulu di atas, lalu Edit.", "bad");
          const namaLama = b.nama, ubahHarga = beli !== he.modal || jual !== he.jual;
          /* nama / kategori diubah di satu toko, padahal barang ini juga dipakai toko lain → pisahkan dulu */
          if (!isNew && satu && (nama !== b.nama || kat !== b.kat || bedaInduk) && App.dipakaiLain(b, satu)) { b = App.pisahBarang(b, satu); ket = App.ketengDari(b, satu); }
          Object.assign(b, { nama, kat, sparepart: kat === 'service', min: +$('#b-min', m).value || 0 });
          if (satu) { if (isNew) b.outlets = [satu]; else App.masukOutlet(b, satu); }
          else { const mo = $$('[data-mo]', m); const lain = isNew ? [] : Array.isArray(b.outlets) ? b.outlets.filter((x) => !mo.some((i) => i.dataset.mo === x)) : DB.outlets.filter((o) => !mo.some((i) => i.dataset.mo === o.id)).map((o) => o.id);
            b.outlets = [...lain, ...mo.filter((i) => i.checked).map((i) => i.dataset.mo)];
            if (isNew) $$('[data-o]', m).forEach((i) => { if (+i.value) App.masukOutlet(b, i.dataset.o); }); }
          if (kat === 'voucher') b.blank = !!($('#v-bl', m) && $('#v-bl', m).checked); else delete b.blank;
          if (kat === 'keteng') { const ind = $('#k-ind', m).value; if (ind) { b.induk = ind; const v = +$('#k-isi', m).value; if (v > 0) b.isi = v; else delete b.isi; } else { delete b.induk; delete b.isi; } }
          else { delete b.induk; delete b.isi; }
          if (isNew) { $$('[data-o]', m).forEach((i) => { b.stok[i.dataset.o] = +i.value || 0; if (+i.value) DB.mutasiStok.push({ id: uid(), barangId: b.id, outletId: i.dataset.o, qty: +i.value, sumber: 'stok awal', waktu: new Date().toISOString(), userId: App.user().id }); }); DB.barang.push(b); }
          const tokoH = App.tokoEdit(b);
          if (isNew) { Object.assign(b, { hargaBeli: beli, hargaJual: jual }); App.kunciHarga(App.outletsOf(curO)); }
          else {
            if (ubahHarga) { App.setHarga(b, beli, jual, tokoH); if (!satu) Object.assign(b, { hargaBeli: beli, hargaJual: jual }); }
            App.kunciHarga(App.outletsOf(curO)); /* toko yang baru dicentang ikut mendapat harga */
          }
          /* rokok → buat / perbarui barang keteng turunan */
          const rk = $('#r-k', m);
          if (kat === 'rokok' && rk) {
            if (rk.checked) {
              const isi = +$('#r-isi', m).value, hj = num($('#r-j', m).value);
              if (ket) {
                if (isi && (beli !== he.modal || isi !== ket.isi)) App.setHarga(ket, Math.round(beli / isi), hj, tokoH); else if (hj !== heK.jual) tokoH.forEach((o) => App.setJual(ket, o, hj));
                if (nama !== namaLama) ket.nama = 'Keteng ' + nama;
                if (isi) ket.isi = isi; else delete ket.isi; if (satu) App.masukOutlet(ket, satu); else ket.outlets = [...b.outlets];
              } else DB.barang.push({ id: uid(), kat: 'keteng', nama: 'Keteng ' + nama, hargaBeli: Math.round(beli / isi), hargaJual: hj, stok: Object.fromEntries(DB.outlets.map((o) => [o.id, 0])), min: 0, induk: b.id, isi, outlets: satu ? [satu] : [...b.outlets] });
              App.kunciHarga(App.outletsOf(curO));
            } else if (ket) { const k = satu ? App.pisahBarang(ket, satu) : ket; delete k.induk; delete k.isi; }
          }
          App.log(isNew ? 'barang baru' : 'edit barang', b.nama); App.save(); close(); if (onSaved) onSaved(b); else App.views.stok(el);
        };
        const d = $('#b-del', m);
        if (d) d.onclick = async () => { const dari = App.outletsOf(curO).filter((o) => App.diOutlet(b, o.id)); if (!(await App.ask(`Hapus ${b.nama} dari ${dari.map((o) => o.nama).join(' & ')}?`, { ok: 'Hapus', danger: true }))) return; dari.forEach((o) => App.lepasBarang(b, o.id)); App.log('hapus barang', `${b.nama} (${dari.map((o) => o.nama).join(', ')})`); App.save(); close(); App.views.stok(el); };
      },
    });
  }

  function formStok(b, mode, el) {
    const outlet = App.outletId();
    const outs = App.outletsOf(outlet);
    const ha = App.hargaAktif(b, outs[0].id);
    const ind = mode === 'restock' && b.isi > 0 ? App.indukKeteng(b) : null, isi = b.isi; /* keteng: bisa diambil dari rokok bungkusnya */
    App.modal((mode === 'restock' ? 'Tambah stok: ' : 'Stok opname: ') + b.nama, `<div class="grid g2">
      <label class="f">Outlet<select id="s-o">${outs.map((o) => `<option value="${o.id}">${esc(o.nama)} (stok ${b.stok[o.id] || 0})</option>`).join('')}</select></label>
      ${ind ? `<label class="f">Asal stok<select id="s-src"><option value="bks">Ambil dari rokok bungkus</option><option value="luar">Barang masuk dari luar (per batang)</option></select></label>
        <label class="f" data-bks>Jumlah bungkus yang dibuka<input id="s-n" type="number" min="1" step="1" inputmode="numeric"></label>
        <p class="small" data-bks id="s-info" style="grid-column:1/-1;margin:0"></p>` : ''}
      ${mode === 'restock' && !ind && b.kat === 'keteng' ? `<p class="small muted" style="grid-column:1/-1;margin:0">${App.indukKeteng(b) ? 'Isi per bungkus belum diisi, jadi stok bungkus tidak ikut berkurang. Isi dulu lewat Edit → Isi per bungkus.' : 'Keteng ini belum terhubung ke rokok bungkusnya, jadi stok bungkus tidak ikut berkurang. Hubungkan lewat Edit → Rokok bungkus induk.'}</p>` : ''}
      <label class="f" data-luar>${mode === 'restock' ? 'Jumlah masuk' : 'Jumlah fisik sebenarnya'}<input id="s-q" type="number" min="0"></label>
      ${mode === 'restock' ? `<label class="f" data-luar>Harga modal barang masuk<input id="s-h" data-money value="${ha.modal}"></label><label class="f" data-luar>Harga jual (langsung berlaku di toko ini)<input id="s-j" data-money value="${ha.jual}"></label>
        <label class="f" data-luar style="grid-column:1/-1">Supplier<select id="s-sup"><option value="">— tanpa supplier —</option>${DB.supplier.map((s) => `<option value="${s.id}">${esc(s.nama)}</option>`).join('')}</select></label>
        <p class="small muted" data-luar style="grid-column:1/-1;margin:0">Modal barang masuk dihitung terpisah dari stok lama (FIFO). Untuk nota lengkap gunakan menu Pembelian (Stok).</p>` : '<label class="f" style="grid-column:1/-1">Keterangan<input id="s-ket"></label>'}</div>`, {
      foot: '<button class="btn primary" id="s-save">Simpan</button>',
      onMount: (m, close) => {
        App.moneyInputs(m);
        const dariBks = () => !!ind && $('#s-src', m).value === 'bks';
        if (ind) {
          const segar = () => {
            const bks = dariBks(), o = $('#s-o', m).value, n = Math.max(0, Math.floor(+$('#s-n', m).value || 0)), sb = (ind.stok || {})[o] || 0, sk = (b.stok || {})[o] || 0;
            $$('[data-bks]', m).forEach((x) => (x.style.display = bks ? '' : 'none'));
            $$('[data-luar]', m).forEach((x) => (x.style.display = bks ? 'none' : ''));
            $('#s-info', m).innerHTML = `1 bungkus = <b>${isi} batang</b><br>${esc(ind.nama)}: <b>${sb}</b>${n ? ` → <b>${sb - n}</b>` : ''} bungkus<br>${esc(b.nama)}: <b>${sk}</b>${n ? ` → <b>${sk + n * isi}</b>` : ''} batang${n > sb ? '<br><span style="color:var(--bad)">Stok bungkus tidak cukup.</span>' : ''}`;
          };
          $('#s-src', m).onchange = $('#s-o', m).onchange = $('#s-n', m).oninput = segar;
          segar();
        }
        $('#s-save', m).onclick = () => {
          if (dariBks()) {
            const o = $('#s-o', m).value, n = +$('#s-n', m).value, sb = (ind.stok || {})[o] || 0;
            if (!Number.isInteger(n) || n < 1) return toast('Isi jumlah bungkus yang dibuka', 'bad');
            if (n > sb) return toast(`Stok ${ind.nama} di toko ini tinggal ${Math.max(0, sb)} bungkus`, 'bad');
            App.ambilBungkus(b, o, n, 'BUKA-MANUAL'); App.masukOutlet(b, o);
            App.log('buka bungkus', `${ind.nama} -${n} bungkus → ${b.nama} +${n * isi} batang (${App.outletName(o)})`);
            App.save(); close(); App.views.stok(el);
            return toast(`${n} bungkus dibuka jadi ${n * isi} batang`, 'good');
          }
          const o = $('#s-o', m).value, q = +$('#s-q', m).value;
          if ($('#s-q', m).value === '' || q < 0) return toast('Isi jumlah', 'bad');
          const before = b.stok[o] || 0;
          const delta = mode === 'restock' ? q : q - before;
          b.stok[o] = before + delta; if (delta > 0) App.masukOutlet(b, o);
          const mut = { id: uid(), barangId: b.id, outletId: o, qty: delta, sumber: mode === 'restock' ? 'restock' : 'opname', waktu: new Date().toISOString(), userId: App.user().id };
          if (mode === 'restock') { mut.modal = num($('#s-h', m).value); mut.jual = num($('#s-j', m).value); const s = DB.supplier.find((x) => x.id === $('#s-sup', m).value); if (s) { mut.supplierId = s.id; mut.ket = s.nama; } }
          else mut.ket = $('#s-ket', m).value;
          DB.mutasiStok.push(mut);
          if (mode === 'restock' && mut.jual) App.setJual(b, o, mut.jual);
          App.log(mode, `${b.nama} ${delta > 0 ? '+' : ''}${delta}`); App.save(); close(); App.views.stok(el);
        };
      },
    });
  }

  function formSP(p, el) {
    const isNew = !p;
    p = p || { id: uid(), jenis: 'Pulsa', operator: '', nama: '', kode: '', modal: 0, jual: 0, serverId: 'srv_sagara', aktif: true };
    App.modal(isNew ? 'Produk SP baru' : 'Edit produk SP', `<div class="grid g2">
      <label class="f">Jenis<select id="p-j">${['Pulsa', 'Paket', 'Token', 'Tagihan', 'Voucher'].map((x) => `<option ${p.jenis === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="f">Operator / provider<input id="p-op" value="${esc(p.operator)}"></label>
      <label class="f">Nama produk<input id="p-n" value="${esc(p.nama)}"></label>
      <label class="f">Kode produk di server<input id="p-k" value="${esc(p.kode)}"></label>
      <label class="f">Server<select id="p-s">${App.kanalAktif().filter((k) => k.tipe === 'server').map((k) => `<option value="${k.id}" ${p.serverId === k.id ? 'selected' : ''}>${esc(k.nama)}</option>`).join('')}</select></label>
      <label class="f">Aktif<select id="p-a"><option value="1">Ya</option><option value="0" ${p.aktif === false ? 'selected' : ''}>Tidak</option></select></label>
      <label class="f">Harga modal${p.adminSaja ? ' (biaya dari server)' : ''}<input id="p-m" data-money value="${p.modal}"></label>
      <label class="f">${p.adminSaja ? 'Admin ke konsumen' : 'Harga jual'}<input id="p-u" data-money value="${p.jual}"></label>
      <label class="row small" style="grid-column:1/-1"><input type="checkbox" id="p-ad" ${p.adminSaja ? 'checked' : ''}> Produk tagihan (nominal diisi saat transaksi, laba dari admin)</label></div>`, {
      foot: '<button class="btn primary" id="p-save">Simpan</button>',
      onMount: (m, close) => {
        App.moneyInputs(m);
        $('#p-save', m).onclick = () => {
          Object.assign(p, { jenis: $('#p-j', m).value, operator: $('#p-op', m).value.trim(), nama: $('#p-n', m).value.trim(), kode: $('#p-k', m).value.trim(), serverId: $('#p-s', m).value, aktif: $('#p-a', m).value === '1', modal: num($('#p-m', m).value), jual: num($('#p-u', m).value), adminSaja: $('#p-ad', m).checked });
          if (!p.nama) return toast('Isi nama produk', 'bad');
          if (isNew) DB.produkSP.push(p);
          App.log('produk SP', p.nama); App.save(); close(); App.views.stok(el);
        };
      },
    });
  }

  /* =================== SUPPLIER =================== */
  function renderSupplier(box, kelola, rerender) {
    const stat = {};
    DB.pembelian.forEach((p) => { const s = (stat[p.supplierId] = stat[p.supplierId] || { n: 0, tot: 0, hutang: 0 }); s.n++; s.tot += p.total; if (p.status === 'hutang') s.hutang += p.total; });
    box.innerHTML = `<div class="card"><div class="card-head"><h3>Supplier</h3>${kelola ? '<button class="btn primary" id="su-add">＋ Supplier</button>' : ''}</div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Nama</th><th>No. HP / WA</th><th>Alamat</th><th>Catatan</th><th class="num">Pembelian</th><th class="num">Total</th><th class="num">Belum dibayar</th>${kelola ? '<th></th>' : ''}</tr></thead><tbody>
      ${DB.supplier.map((s) => { const st = stat[s.id] || { n: 0, tot: 0, hutang: 0 }; return `<tr><td><b>${esc(s.nama)}</b></td><td>${s.hp ? `<a href="https://wa.me/${waNo(s.hp)}" target="_blank" rel="noopener">${esc(s.hp)}</a>` : '-'}</td><td class="small">${esc(s.alamat || '')}</td><td class="small">${esc(s.ket || '')}</td><td class="num">${st.n}</td><td class="num">${rp(st.tot)}</td><td class="num">${st.hutang ? `<span class="badge bad">${rp(st.hutang)}</span>` : '-'}</td>${kelola ? `<td><button class="btn sm" data-su="${s.id}">Edit</button></td>` : ''}</tr>`; }).join('') || '<tr><td colspan="8" class="muted">Belum ada supplier.</td></tr>'}
      </tbody></table></div></div>`;
    if (kelola) {
      $('#su-add', box).onclick = () => App.formSupplier(null, rerender);
      $$('[data-su]', box).forEach((b) => (b.onclick = () => App.formSupplier(DB.supplier.find((x) => x.id === b.dataset.su), rerender)));
    }
  }
  App.formSupplier = (s, done) => {
    const isNew = !s;
    s = s || { id: uid(), nama: '', hp: '', alamat: '', ket: '' };
    App.modal(isNew ? 'Supplier baru' : 'Edit supplier', `<div class="grid g2">
      <label class="f">Nama supplier<input id="su-n" value="${esc(s.nama)}"></label><label class="f">No. HP / WhatsApp<input id="su-h" inputmode="tel" value="${esc(s.hp)}"></label>
      <label class="f" style="grid-column:1/-1">Alamat<input id="su-a" value="${esc(s.alamat)}"></label><label class="f" style="grid-column:1/-1">Catatan<input id="su-k" value="${esc(s.ket)}"></label></div>`, {
      foot: `${!isNew ? '<button class="btn danger" id="su-del">Hapus</button>' : ''}<button class="btn primary" id="su-save">Simpan</button>`,
      onMount: (m, close) => {
        $('#su-save', m).onclick = () => {
          const nama = $('#su-n', m).value.trim(); if (!nama) return toast('Isi nama supplier', 'bad');
          Object.assign(s, { nama, hp: $('#su-h', m).value.trim(), alamat: $('#su-a', m).value.trim(), ket: $('#su-k', m).value.trim() });
          if (isNew) DB.supplier.push(s);
          App.log(isNew ? 'supplier baru' : 'edit supplier', nama); App.save(); close(); done && done(s);
        };
        const d = $('#su-del', m);
        if (d) d.onclick = async () => { if (!(await App.ask('Hapus supplier ' + s.nama + '? Riwayat pembelian tetap tersimpan.', { ok: 'Hapus', danger: true }))) return; DB.supplier = DB.supplier.filter((x) => x.id !== s.id); App.save(); close(); done && done(); };
      },
    });
  };

  /* =================== PEMBELIAN (STOK) =================== */
  let pbQ = '', pbSt = '';
  App.views.pembelian = (el) => {
    const outlet = App.outletId();
    const q = pbQ.toLowerCase();
    const supNama = (id) => (DB.supplier.find((s) => s.id === id) || {}).nama || '-';
    const list = DB.pembelian.filter((p) => App.inScope(p.outletId, outlet) && (!pbSt || p.status === pbSt) && (!q || supNama(p.supplierId).toLowerCase().includes(q) || (p.nota || '').toLowerCase().includes(q) || p.items.some((i) => i.nama.toLowerCase().includes(q)))).sort((a, b) => b.waktu.localeCompare(a.waktu));
    const hutang = sum(DB.pembelian.filter((p) => App.inScope(p.outletId, outlet) && p.status === 'hutang'), (p) => p.total);
    el.innerHTML = `<div class="page-head"><div class="ph-ic">🛍️</div><div><h1>Pembelian (Stok)</h1><span class="muted">Barang masuk otomatis menambah stok Inventory · harga mengikuti FIFO</span></div><span class="grow"></span><button class="btn" id="pb-sup">👥 Supplier</button><button class="btn primary" id="pb-new">＋ Pembelian baru</button></div>
      <div class="grid g3" style="margin-bottom:14px"><div class="stat"><div class="lbl">Pembelian bulan ini</div><div class="val">${rp(sum(DB.pembelian.filter((p) => App.inScope(p.outletId, outlet) && p.waktu.slice(0, 7) === dstr().slice(0, 7)), (p) => p.total))}</div></div>
        <div class="stat"><div class="lbl">Belum dibayar (hutang supplier)</div><div class="val" style="color:${hutang ? 'var(--bad)' : 'inherit'}">${rp(hutang)}</div></div><div class="stat"><div class="lbl">Jumlah supplier</div><div class="val">${DB.supplier.length}</div></div></div>
      <div class="card"><div class="row" style="margin-bottom:10px"><input id="pb-q" placeholder="Cari barang, nota, atau supplier…" value="${esc(pbQ)}" style="flex:1"><select id="pb-st"><option value="">Semua status</option><option value="lunas" ${pbSt === 'lunas' ? 'selected' : ''}>Lunas</option><option value="hutang" ${pbSt === 'hutang' ? 'selected' : ''}>Belum dibayar</option></select></div>
      <div class="pb-list">${list.map((p) => `<div class="pb-it" data-pb="${p.id}"><div class="pb-ic ${p.status}">${p.status === 'hutang' ? '⏳' : '✅'}</div><div class="grow"><b>${esc(p.items.slice(0, 2).map((i) => i.nama).join(', '))}</b>${p.items.length > 2 ? ` <span class="small muted">(+${p.items.length - 2} lainnya)</span>` : ''}
        <div class="small muted">🚚 ${esc(supNama(p.supplierId))} · Nota: ${esc(p.nota || p.no)} · ${fmtTgl(p.waktu)}${outlet === 'all' ? ' · ' + esc(App.outletName(p.outletId).replace('MU Komunika ', '')) : ''}</div></div>
        <div class="num"><div class="small muted">TOTAL PEMBELIAN</div><b>${rp(p.total)}</b></div><span class="badge ${p.status === 'hutang' ? 'bad' : 'good'}">${p.status === 'hutang' ? 'BELUM BAYAR' : 'LUNAS'}</span><span>›</span></div>`).join('') || '<p class="muted">Belum ada pembelian.</p>'}</div></div>`;
    $('#pb-q', el).oninput = (e) => { pbQ = e.target.value; const p = e.target.selectionStart; App.views.pembelian(el); const i = $('#pb-q', el); i.focus(); i.setSelectionRange(p, p); };
    $('#pb-st', el).onchange = (e) => { pbSt = e.target.value; App.views.pembelian(el); };
    $('#pb-new', el).onclick = () => formPembelian(el);
    $('#pb-sup', el).onclick = () => { invTab = 'supplier'; App.go('stok'); };
    $$('[data-pb]', el).forEach((d) => (d.onclick = () => detailPembelian(DB.pembelian.find((p) => p.id === d.dataset.pb), el)));
  };

  const PRIBADI_OPT = (v) => `<option value="${LUAR}" ${v === LUAR ? 'selected' : ''}>👤 Uang Pribadi (tidak memotong kas / saldo toko)</option>`;
  /* HPP terakhir: harga modal pembelian terakhir barang di outlet (fallback modal aktif / harga beli) */
  const hppTerakhir = (b, o) => {
    const m = DB.mutasiStok.filter((x) => x.barangId === b.id && x.sumber === 'pembelian' && x.modal && (!o || x.outletId === o)).sort((a, c) => c.waktu.localeCompare(a.waktu))[0];
    return m ? m.modal : App.hargaAktif(b, o).modal || b.hargaBeli || 0;
  };
  /* dialog CARI PRODUK (scan barcode / ketik nama) — barang dikumpulkan dulu di keranjang,
     lalu dimasukkan sekaligus (tidak perlu bolak-balik buka dialog) */
  function cariProduk(outletOf, onPick, el) {
    let q = '';
    const sel = new Map(); /* barangId -> qty */
    App.modal('', `<div class="cp"><div class="cp-h"><b>${App.ic('search', 18)} CARI PRODUK</b><button class="ib cp-x" data-x title="Tutup">✕</button></div>
      <div class="cp-bar"><label class="cp-in"><svg width="20" height="18" viewBox="0 0 20 18" aria-hidden="true"><path d="M1 2v14M4 2v14M6.5 2v14M9 2v14M12 2v14M14 2v14M17 2v14M19 2v14" stroke="currentColor" stroke-width="1.4"/></svg><input id="cp-q" placeholder="Scan barcode atau ketik nama…" autocomplete="off"></label><button class="btn cp-new" id="cp-new">${App.ic('plus', 17)} BARU</button></div>
      <div class="cp-tip">Pilih beberapa barang sekaligus, atur jumlahnya, lalu klik <b>MASUKKAN</b>. Scan barcode berkali-kali juga langsung terkumpul.</div>
      <div class="cp-list" id="cp-list"></div>
      <div class="cp-foot" id="cp-foot"></div></div>`, {
      onMount: (m, close) => {
        m.classList.add('cp-modal');
        const o = outletOf();
        const tutup = async () => { if (sel.size && !(await App.ask(`${sel.size} barang yang dipilih belum dimasukkan. Tutup tanpa memasukkan?`, { ok: 'Tutup', danger: true }))) return; close(); };
        $$('[data-x]', m).forEach((b) => (b.onclick = tutup));
        const hasil = () => {
          const ql = q.trim().toLowerCase();
          return DB.barang.filter((b) => App.diOutlet(b, o)).filter((b) => !ql || b.nama.toLowerCase().includes(ql) || String(b.barcode || b.kode || '').toLowerCase() === ql || katNama(b.kat).toLowerCase().includes(ql))
            .sort((a, b) => a.nama.localeCompare(b.nama)).slice(0, 80);
        };
        const bOf = (id) => DB.barang.find((b) => b.id === id);
        const tambah = (b, n = 1) => { if (!b) return; const v = Math.max(0, (sel.get(b.id) || 0) + n); if (v) sel.set(b.id, v); else sel.delete(b.id); draw(); };
        const daftar = () => [...sel].map(([id, qty]) => ({ b: bOf(id), qty })).filter((x) => x.b && x.qty > 0);
        const masukkan = () => { if (!sel.size) return toast('Belum ada barang dipilih', 'bad'); const ls = daftar(); close(); onPick(ls); };
        const foot = () => {
          const tq = [...sel.values()].reduce((a, c) => a + c, 0);
          $('#cp-foot', m).innerHTML = sel.size
            ? `<div class="cp-chips">${daftar().map(({ b, qty }) => `<span class="cp-chip">${esc(b.nama)} <i>×${qty}</i><button type="button" data-un="${b.id}" title="Hapus">✕</button></span>`).join('')}</div>
               <div class="cp-go"><span><b>${sel.size}</b> barang · total qty <b>${tq}</b></span><button type="button" class="btn cp-ok" id="cp-ok">${App.ic('check', 16)} MASUKKAN ${sel.size} BARANG</button></div>`
            : '<div class="cp-go"><span class="muted">Belum ada barang dipilih</span></div>';
          $$('[data-un]', m).forEach((x) => (x.onclick = () => { sel.delete(x.dataset.un); draw(); }));
          const ok = $('#cp-ok', m); if (ok) ok.onclick = masukkan;
        };
        const draw = () => {
          const ls = hasil();
          const box = $('#cp-list', m), top = box.scrollTop;
          box.innerHTML = ls.map((b) => { const st = (b.stok || {})[o] || 0, n = sel.get(b.id) || 0; return `<div class="cp-item ${n ? 'on' : ''}" data-id="${b.id}"><span class="cp-ic">${n ? `<b>${n}</b>` : App.ic(b.kat === 'rokok' ? 'rokok' : b.kat === 'keteng' ? 'keteng' : 'box', 20)}</span><div class="cp-tx"><b>${esc(b.nama)}</b><span>Stok: <i class="${st > 0 ? '' : 'nol'}">${st}</i> | HPP Terakhir: <i>${rp(hppTerakhir(b, o)).replace('Rp', 'Rp ')}</i> · ${esc(katNama(b.kat))}</span></div>${n
              ? `<div class="cp-step"><button type="button" data-min="${b.id}">−</button><input data-qty="${b.id}" type="number" min="0" value="${n}"><button type="button" data-plus="${b.id}">+</button></div>`
              : `<button type="button" class="btn cp-pick" data-pick="${b.id}">${App.ic('plus', 15)} PILIH</button>`}</div>`; }).join('')
            || `<div class="cp-empty">Produk “${esc(q)}” tidak ditemukan.<br><button class="btn cp-new" id="cp-new2">${App.ic('plus', 15)} Buat produk baru</button></div>`;
          $$('[data-pick]', m).forEach((x) => (x.onclick = (e) => { e.stopPropagation(); tambah(bOf(x.dataset.pick)); }));
          $$('[data-plus]', m).forEach((x) => (x.onclick = (e) => { e.stopPropagation(); tambah(bOf(x.dataset.plus)); }));
          $$('[data-min]', m).forEach((x) => (x.onclick = (e) => { e.stopPropagation(); tambah(bOf(x.dataset.min), -1); }));
          $$('[data-qty]', m).forEach((x) => { x.onclick = (e) => e.stopPropagation(); x.onchange = () => { const v = Math.max(0, Math.floor(+x.value || 0)); if (v) sel.set(x.dataset.qty, v); else sel.delete(x.dataset.qty); draw(); }; });
          $$('.cp-item', m).forEach((x) => (x.onclick = () => tambah(bOf(x.dataset.id))));
          const n2 = $('#cp-new2', m); if (n2) n2.onclick = baru;
          box.scrollTop = top;
          foot();
        };
        /* produk baru: barang yang sudah dipilih tetap ikut, produk baru langsung masuk daftar */
        const baru = () => {
          const ls = daftar();
          close();
          formBarang(null, el, (b) => { if (b) ls.push({ b, qty: 1 }); if (ls.length) onPick(ls); });
          setTimeout(() => { const n = $('#b-nama'); if (n && q && !/^\d+$/.test(q.trim())) n.value = q.trim(); }, 50);
        };
        const qi = $('#cp-q', m);
        qi.oninput = () => { q = qi.value; draw(); };
        /* Enter / scanner: barang langsung masuk keranjang, kolom dikosongkan untuk scan berikutnya */
        qi.onkeydown = (e) => {
          if (e.key !== 'Enter') return; e.preventDefault();
          if (!q.trim()) return masukkan();
          const ls = hasil(); const exact = ls.find((b) => String(b.barcode || b.kode || '').toLowerCase() === q.trim().toLowerCase() || b.nama.toLowerCase() === q.trim().toLowerCase());
          const b = exact || (ls.length === 1 ? ls[0] : null);
          if (!b) return toast('Pilih barang dari daftar', 'bad');
          q = ''; qi.value = ''; tambah(b); toast(b.nama + ' +1', 'good');
        };
        $('#cp-new', m).onclick = baru;
        draw();
        setTimeout(() => qi.focus(), 30);
      },
    });
  }

  function formPembelian(el) {
    const outlet = App.outletId();
    const pilihOutlet = outlet === 'all';
    const rows = [];
    App.modal('🛍️ Pembelian stok baru', `<div class="grid g4">
      ${pilihOutlet ? `<label class="f">Outlet tujuan<select id="pb-o">${App.outletsOf('all').map((o) => `<option value="${o.id}">${esc(o.nama)}</option>`).join('')}</select></label>` : ''}
      <label class="f">Supplier<span style="display:flex;gap:6px"><select id="pb-s" style="flex:1"><option value="">— pilih supplier —</option>${DB.supplier.map((s) => `<option value="${s.id}">${esc(s.nama)}${s.hp ? ' · ' + esc(s.hp) : ''}</option>`).join('')}</select><button type="button" class="btn sm" id="pb-sn" title="Supplier baru">＋</button></span></label>
      <label class="f">No. nota / invoice<input id="pb-n" placeholder="opsional"></label>
      <label class="f">Tanggal<input id="pb-d" type="date" value="${dstr()}"></label></div>
      <div class="pb-head"><b>Daftar barang dibeli</b><button type="button" class="btn pb-addbtn" id="pb-add">${App.ic('plus', 17)} TAMBAH BARANG</button></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th style="width:34px">No</th><th style="width:36%">Produk</th><th class="num">Qty</th><th class="num">Harga modal (beli)</th><th class="num">Subtotal</th><th></th></tr></thead><tbody id="pb-rows"></tbody></table></div>
      <div class="grid g3" style="margin-top:12px;align-items:end">
        <label class="f">Pembayaran<select id="pb-st"><option value="lunas">Lunas — bayar sekarang</option><option value="hutang">Belum dibayar (hutang ke supplier)</option></select></label>
        <label class="f" id="pb-kw">Dibayar dari<select id="pb-k"></select></label>
        <div class="stat hl"><div class="lbl">Total pembelian</div><div class="val" id="pb-tot">Rp0</div></div></div>
      <label class="f" style="margin-top:8px">Catatan<input id="pb-ket"></label>`, {
      wide: true,
      foot: '<button class="btn primary" id="pb-save">Simpan & tambah stok</button>',
      onMount: (m, close) => {
        const outOf = () => (pilihOutlet ? $('#pb-o', m).value : outlet);
        const fillKanal = () => { const v = $('#pb-k', m).value || 'cash'; $('#pb-k', m).innerHTML = App.kanalOpts(App.kanalAktif().filter((k) => k.tipe !== 'server'), v, App.saldoNow(outOf()).saldo) + PRIBADI_OPT(v); };
        const total = () => sum(rows, (r) => r.qty * r.modal);
        const draw = () => {
          $('#pb-rows', m).innerHTML = rows.map((r, i) => { const b = DB.barang.find((x) => x.id === r.barangId); return `<tr data-i="${i}"><td class="muted">${i + 1}</td><td><b style="text-transform:uppercase">${esc(b ? b.nama : '-')}</b><div class="small muted">stok sekarang ${b ? b.stok[outOf()] || 0 : 0} · HPP terakhir ${fmtNum(b ? hppTerakhir(b, outOf()) : 0)}</div></td><td class="num"><input data-f="qty" type="number" min="1" value="${r.qty}" style="width:70px"></td><td class="num"><input data-f="modal" data-money value="${r.modal || ''}" style="width:120px"></td><td class="num">${fmtNum(r.qty * r.modal)}</td><td><button class="btn sm danger" data-x="${i}">×</button></td></tr>`; }).join('')
            || '<tr><td colspan="6" class="muted" style="text-align:center;padding:22px">Belum ada barang. Klik <b>TAMBAH BARANG</b> lalu cari / scan produk.</td></tr>';
          App.moneyInputs($('#pb-rows', m));
          $('#pb-tot', m).textContent = rp(total());
          $$('#pb-rows tr[data-i]', m).forEach((tr) => {
            const r = rows[+tr.dataset.i];
            $('[data-f=qty]', tr).oninput = (e) => { r.qty = Math.max(0, +e.target.value || 0); $('td:nth-child(5)', tr).textContent = fmtNum(r.qty * r.modal); $('#pb-tot', m).textContent = rp(total()); };
            $('[data-f=modal]', tr).addEventListener('input', (e) => { r.modal = num(e.target.value); $('td:nth-child(5)', tr).textContent = fmtNum(r.qty * r.modal); $('#pb-tot', m).textContent = rp(total()); });
          });
          $$('[data-x]', m).forEach((b) => (b.onclick = () => { rows.splice(+b.dataset.x, 1); draw(); }));
        };
        /* terima banyak barang sekaligus dari dialog Cari Produk: [{ b, qty }] */
        const tambah = (ls) => {
          ls.forEach(({ b, qty }) => {
            const ada = rows.find((r) => r.barangId === b.id);
            if (ada) ada.qty += qty; else rows.push({ barangId: b.id, qty, modal: hppTerakhir(b, outOf()) });
          });
          draw(); toast(`${ls.length} barang masuk ke daftar`, 'good');
        };
        draw(); fillKanal();
        if (pilihOutlet) $('#pb-o', m).onchange = () => { fillKanal(); draw(); };
        $('#pb-add', m).onclick = () => cariProduk(outOf, tambah, el);
        $('#pb-st', m).onchange = (e) => ($('#pb-kw', m).style.visibility = e.target.value === 'lunas' ? '' : 'hidden');
        $('#pb-sn', m).onclick = () => App.formSupplier(null, (s) => { if (s) { $('#pb-s', m).insertAdjacentHTML('beforeend', `<option value="${s.id}">${esc(s.nama)}</option>`); $('#pb-s', m).value = s.id; } });
        $('#pb-save', m).onclick = () => {
          const items = rows.filter((r) => r.barangId && r.qty > 0);
          if (!items.length) return toast('Isi minimal satu barang', 'bad');
          if (items.some((r) => !r.modal)) return toast('Isi harga modal setiap barang', 'bad');
          const o = outOf();
          const tgl = $('#pb-d', m).value || dstr();
          const waktu = tgl === dstr() ? new Date().toISOString() : new Date(tgl + 'T12:00:00').toISOString();
          const status = $('#pb-st', m).value;
          const p = { id: uid(), no: App.nextNo('PB'), nota: $('#pb-n', m).value.trim(), outletId: o, supplierId: $('#pb-s', m).value, waktu, userId: App.user().id, status, ket: $('#pb-ket', m).value.trim(),
            items: items.map((r) => { const b = DB.barang.find((x) => x.id === r.barangId); return { barangId: b.id, nama: b.nama, kat: b.kat, qty: r.qty, modal: r.modal }; }) };
          p.total = sum(p.items, (i) => i.qty * i.modal);
          p.items.forEach((i) => {
            const b = DB.barang.find((x) => x.id === i.barangId);
            b.stok[o] = (b.stok[o] || 0) + i.qty; App.masukOutlet(b, o);
            DB.mutasiStok.push({ id: uid(), barangId: b.id, outletId: o, qty: i.qty, modal: i.modal, sumber: 'pembelian', ref: p.no, ket: (DB.supplier.find((s) => s.id === p.supplierId) || {}).nama || '', supplierId: p.supplierId || undefined, waktu, userId: p.userId });
          });
          if (status === 'lunas') { p.kanal = $('#pb-k', m).value; p.dibayar = waktu; if (p.kanal !== LUAR) DB.pengeluaran.push({ id: uid(), outletId: o, kasirId: p.userId, waktu, kategori: 'Pembelian stok', nominal: p.total, kanal: p.kanal, ket: `${p.no}${p.nota ? ' / ' + p.nota : ''}`, pembelianId: p.id }); }
          DB.pembelian.push(p);
          App.log('pembelian stok', `${p.no} ${rp(p.total)} (${status})`); App.save(); close(); toast('Pembelian disimpan, stok bertambah', 'good'); App.views.pembelian(el);
        };
      },
    });
  }

  function detailPembelian(p, el) {
    const sup = DB.supplier.find((s) => s.id === p.supplierId);
    App.modal('Pembelian ' + (p.nota || p.no), `<p class="small muted" style="margin-top:0">${fmtTglJam(p.waktu)} · ${esc(App.outletName(p.outletId))} · oleh ${esc(App.userName(p.userId))}</p>
      <p>Supplier: <b>${esc(sup ? sup.nama : '-')}</b>${sup && sup.hp ? ` · <a href="https://wa.me/${waNo(sup.hp)}" target="_blank" rel="noopener">${esc(sup.hp)}</a>` : ''}</p>
      <table class="t"><thead><tr><th>Barang</th><th class="num">Qty</th><th class="num">Modal</th><th class="num">Subtotal</th></tr></thead><tbody>${p.items.map((i) => `<tr><td>${esc(i.nama)}</td><td class="num">${i.qty}</td><td class="num">${fmtNum(i.modal)}</td><td class="num">${fmtNum(i.qty * i.modal)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3">Total</td><td class="num">${rp(p.total)}</td></tr></tfoot></table>
      <p>Status: <span class="badge ${p.status === 'hutang' ? 'bad' : 'good'}">${p.status === 'hutang' ? 'Belum dibayar' : 'Lunas'}</span>${p.kanal ? ' via ' + esc(p.kanal === LUAR ? 'Uang Pribadi' : App.kanalNama(p.kanal)) : ''}${p.ket ? '<br><span class="small muted">' + esc(p.ket) + '</span>' : ''}</p>
      ${p.status === 'hutang' ? `<div class="row"><label class="f" style="flex:1">Bayar dari<select id="pd-k">${App.kanalOpts(App.kanalAktif().filter((k) => k.tipe !== 'server'), 'cash', App.saldoNow(p.outletId).saldo)}${PRIBADI_OPT('')}</select></label></div>` : ''}`, {
      wide: true,
      foot: p.status === 'hutang' ? '<button class="btn primary" id="pd-pay">💸 Tandai lunas & catat pembayaran</button>' : '',
      onMount: (m, close) => {
        const b = $('#pd-pay', m);
        if (b) b.onclick = () => {
          p.status = 'lunas'; p.kanal = $('#pd-k', m).value; p.dibayar = new Date().toISOString(); if (p.kanal !== LUAR)
          DB.pengeluaran.push({ id: uid(), outletId: p.outletId, kasirId: App.user().id, waktu: p.dibayar, kategori: 'Pembelian stok', nominal: p.total, kanal: p.kanal, ket: `Pelunasan ${p.no}${p.nota ? ' / ' + p.nota : ''}`, pembelianId: p.id });
          App.log('bayar pembelian', `${p.no} ${rp(p.total)}`); App.save(); close(); toast('Pembelian lunas', 'good'); App.views.pembelian(el);
        };
      },
    });
  }

  /* =================== PELANGGAN =================== */
  let plgQ = '';
  let plgUrut = 'nominal'; // 'nominal' = total Rp terbesar, 'trx' = jumlah transaksi terbanyak, 'admin' = total biaya admin terbesar
  App.views.pelanggan = (el) => {
    const full = App.can('pelanggan.full');
    /* per outlet: hanya pelanggan & transaksi outlet yang dipilih (Semua outlet = gabungan satu pembukuan) */
    const outlet = App.outletId();
    const semua = !outlet || outlet === 'all';
    const stats = {}, punyaTrx = new Set();
    DB.transaksi.forEach((t) => { if (t.pelangganId) punyaTrx.add(t.pelangganId); if (t.pelangganId && t.status !== 'batal' && App.inScope(t.outletId, outlet)) { const s = (stats[t.pelangganId] = stats[t.pelangganId] || { n: 0, tot: 0, adm: 0, last: '' }); s.n++; s.tot += t.total; s.adm += +t.admin || 0; if (t.waktu > s.last) s.last = t.waktu; } });
    const q = plgQ.toLowerCase();
    /* pelanggan lama tanpa outlet: isi sekali dari outlet tempat paling sering bertransaksi */
    const hit = {};
    DB.transaksi.forEach((t) => { if (t.pelangganId && t.outletId) { const h = (hit[t.pelangganId] = hit[t.pelangganId] || {}); h[t.outletId] = (h[t.outletId] || 0) + 1; } });
    let isi = 0;
    DB.pelanggan.forEach((p) => { if (!p.outletId && hit[p.id]) { p.outletId = Object.entries(hit[p.id]).sort((x, y) => y[1] - x[1])[0][0]; isi++; } });
    if (isi) App.save();
    const diOutlet = (p) => (p.outletId ? App.inScope(p.outletId, outlet) : false) || !!stats[p.id]
      || (semua && !p.outletId && !punyaTrx.has(p.id)); /* data lama tanpa outlet & tanpa transaksi: hanya tampil di Semua outlet */
    const list = DB.pelanggan.filter(diOutlet).filter((p) => !q || p.nama.toLowerCase().includes(q) || (p.hp || '').includes(q) || p.akun.some((a) => a.nomor.includes(q) || a.atasNama.toLowerCase().includes(q)));
    // Urutkan sesuai tombol: total nominal terbesar, atau jumlah transaksi terbanyak
    const totOf = (p) => (stats[p.id] ? stats[p.id].tot : 0);
    const nOf = (p) => (stats[p.id] ? stats[p.id].n : 0);
    const admOf = (p) => (stats[p.id] ? stats[p.id].adm : 0);
    const byNama = (a, b) => (a.nama || '').localeCompare(b.nama || '');
    list.sort(plgUrut === 'admin'
      ? (a, b) => admOf(b) - admOf(a) || nOf(b) - nOf(a) || byNama(a, b)
      : plgUrut === 'trx'
      ? (a, b) => nOf(b) - nOf(a) || totOf(b) - totOf(a) || byNama(a, b)
      : (a, b) => totOf(b) - totOf(a) || nOf(b) - nOf(a) || byNama(a, b));
    el.innerHTML = `<div class="card-head"><div><h1>Data Pelanggan</h1><span class="muted small">${esc(App.outletName(outlet))}</span></div><button class="btn primary" id="p-add">+ Pelanggan</button></div>
      <div class="card"><div class="row" style="margin-bottom:10px"><input id="pq" placeholder="Cari nama, HP, nomor rekening / e-wallet…" value="${esc(plgQ)}" style="flex:1"><span class="muted small">${list.length} pelanggan</span></div>
      <div class="row" style="margin-bottom:10px;gap:8px;align-items:center"><span class="small muted">Urutkan:</span><div class="urut-box" id="p-urut"><button data-u="trx" class="${plgUrut === 'trx' ? 'on' : ''}">Jumlah Transaksi Terbanyak</button><button data-u="nominal" class="${plgUrut === 'nominal' ? 'on' : ''}">Total Nominal Terbesar</button><button data-u="admin" class="${plgUrut === 'admin' ? 'on' : ''}">Biaya Admin Terbesar</button></div></div>
      ${!full ? '<div class="alert">🔒 Nomor rekening disamarkan untuk kasir. Nomor lengkap otomatis terisi saat dipakai di transaksi.</div>' : ''}
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Nama</th><th>No. HP</th><th>Rekening & e-wallet</th><th class="num">Transaksi</th><th class="num">Total</th><th class="num">Total Admin</th><th>Terakhir</th><th></th></tr></thead><tbody>
      ${list.map((p) => { const s = stats[p.id] || { n: 0, tot: 0, adm: 0 }; return `<tr><td><b>${esc(p.nama)}</b>${p.langganan ? ' <span class="badge pri">Langganan</span>' : ''}<div class="small muted">${esc(p.catatan || '')}</div></td><td>${esc(p.hp || '-')}</td><td class="small">${p.akun.map((a) => `<div>${a.jenis === 'bank' ? '🏦' : '📱'} ${esc(a.penyedia)} · ${esc(full ? a.nomor : maskNo(a.nomor))} · ${esc(a.atasNama)}</div>`).join('')}</td><td class="num">${s.n}</td><td class="num">${rp(s.tot)}</td><td class="num">${plgUrut === 'admin' ? '<b>' + rp(s.adm) + '</b>' : rp(s.adm)}</td><td class="small">${s.last ? fmtTgl(s.last) : '-'}</td><td><button class="btn sm" data-e="${p.id}">${full ? 'Edit' : 'Lihat'}</button></td></tr>`; }).join('') || '<tr><td colspan="8" class="muted">Tidak ada data.</td></tr>'}
      </tbody></table></div></div>`;
    $('#pq', el).oninput = (e) => { plgQ = e.target.value; const pos = e.target.selectionStart; App.views.pelanggan(el); const i = $('#pq', el); i.focus(); i.setSelectionRange(pos, pos); };
    $$('#p-urut [data-u]', el).forEach((b) => (b.onclick = () => { plgUrut = b.dataset.u; App.views.pelanggan(el); }));
    $('#p-add', el).onclick = () => formPlg(null, el);
    $$('[data-e]', el).forEach((b) => (b.onclick = () => formPlg(DB.pelanggan.find((x) => x.id === b.dataset.e), el)));
  };

  function formPlg(p, el) {
    const isNew = !p;
    const full = App.can('pelanggan.full');
    const edit = isNew || full;
    const curOutlet = App.outletId();
    const pilihOutlet = isNew && (!curOutlet || curOutlet === 'all');
    p = p ? JSON.parse(JSON.stringify(p)) : { id: uid(), outletId: pilihOutlet ? '' : curOutlet, nama: '', hp: '', catatan: '', langganan: false, akun: [] };
    const akunRow = (a) => `<div class="grid" style="grid-template-columns:110px 1fr 1.3fr 1.3fr 36px;gap:6px;margin-bottom:6px" data-a="${a.id}">
      <select data-f="jenis" ${edit ? '' : 'disabled'}><option value="bank" ${a.jenis === 'bank' ? 'selected' : ''}>Bank</option><option value="ewallet" ${a.jenis === 'ewallet' ? 'selected' : ''}>E-wallet</option></select>
      <input data-f="penyedia" list="dl-peny" placeholder="BRI / DANA" value="${esc(a.penyedia)}" ${edit ? '' : 'disabled'}>
      <input data-f="nomor" placeholder="Nomor" value="${esc(full || !a.nomor ? a.nomor : maskNo(a.nomor))}" ${edit && (full || !a.nomor) ? '' : 'disabled'}>
      <input data-f="atasNama" placeholder="Atas nama" value="${esc(a.atasNama)}" ${edit ? '' : 'disabled'}>
      ${edit ? '<button class="btn sm danger" data-rm>×</button>' : '<span></span>'}</div>`;
    const hist = DB.transaksi.filter((t) => t.pelangganId === p.id).slice(-10).reverse();
    App.modal(isNew ? 'Pelanggan baru' : p.nama, `<datalist id="dl-peny">${[...BANKS, ...EWALLETS].map((x) => `<option value="${x}">`).join('')}</datalist>
      <div class="grid g2"><label class="f">Nama<input id="c-n" value="${esc(p.nama)}" ${edit ? '' : 'disabled'}></label><label class="f">No. HP / WhatsApp<input id="c-h" value="${esc(p.hp)}" ${edit ? '' : 'disabled'}></label>
      <label class="f" style="grid-column:1/-1">Catatan<input id="c-c" value="${esc(p.catatan)}" ${edit ? '' : 'disabled'}></label>
      ${pilihOutlet ? `<label class="f" style="grid-column:1/-1">Outlet<select id="c-o">${App.outletsOf('all').map((o) => `<option value="${o.id}">${esc(o.nama)}</option>`).join('')}</select></label>` : ''}
      <label class="row small"><input type="checkbox" id="c-l" ${p.langganan ? 'checked' : ''} ${edit ? '' : 'disabled'}> Pelanggan langganan</label></div>
      <h3 style="margin-top:14px">Rekening & e-wallet</h3><div id="c-akun">${p.akun.map(akunRow).join('')}</div>${edit ? '<button class="btn sm" id="c-add">+ Tambah rekening / e-wallet</button>' : ''}
      ${hist.length ? `<h3 style="margin-top:14px">10 transaksi terakhir</h3><table class="t"><tbody>${hist.map((t) => `<tr><td class="small">${fmtTglJam(t.waktu)}</td><td>${esc(menuById(t.menu).nama)}</td><td class="num">${rp(t.total)}</td></tr>`).join('')}</tbody></table>` : ''}
      <p class="small muted" style="margin-top:10px">Data rekening hanya dipakai untuk layanan transaksi pelanggan dan disimpan atas persetujuan pelanggan.</p>`, {
      wide: true,
      foot: edit ? `${!isNew && App.user().role === 'owner' ? '<button class="btn danger" id="c-del">Hapus</button>' : ''}<button class="btn primary" id="c-save">Simpan</button>` : '',
      onMount: (m, close) => {
        const bindRm = () => $$('[data-rm]', m).forEach((b) => (b.onclick = () => b.parentElement.remove()));
        bindRm();
        const add = $('#c-add', m);
        if (add) add.onclick = () => { $('#c-akun', m).insertAdjacentHTML('beforeend', akunRow({ id: uid(), jenis: 'bank', penyedia: '', nomor: '', atasNama: '' })); bindRm(); };
        const sv = $('#c-save', m);
        if (sv) sv.onclick = () => {
          const orig = DB.pelanggan.find((x) => x.id === p.id);
          p.nama = $('#c-n', m).value.trim(); if (!p.nama) return toast('Isi nama', 'bad');
          if (pilihOutlet) p.outletId = $('#c-o', m).value;
          p.hp = $('#c-h', m).value.trim(); p.catatan = $('#c-c', m).value; p.langganan = $('#c-l', m).checked;
          p.akun = $$('[data-a]', m).map((r) => {
            const old = orig && orig.akun.find((a) => a.id === r.dataset.a);
            const nomorIn = $('[data-f=nomor]', r);
            return { id: r.dataset.a, jenis: $('[data-f=jenis]', r).value, penyedia: $('[data-f=penyedia]', r).value.trim(), nomor: nomorIn.disabled && old ? old.nomor : nomorIn.value.replace(/\s/g, ''), atasNama: $('[data-f=atasNama]', r).value.trim().toUpperCase() };
          }).filter((a) => a.nomor);
          if (orig) Object.assign(orig, p); else DB.pelanggan.push(p);
          App.log(isNew ? 'pelanggan baru' : 'edit pelanggan', p.nama); App.save(); close(); App.views.pelanggan(el);
        };
        const d = $('#c-del', m);
        if (d) d.onclick = async () => { if (!(await App.ask('Hapus pelanggan ' + p.nama + ' beserta data rekeningnya?', { ok: 'Hapus', danger: true }))) return; DB.pelanggan = DB.pelanggan.filter((x) => x.id !== p.id); App.log('hapus pelanggan', p.nama); App.save(); close(); App.views.pelanggan(el); };
      },
    });
  }
})();
