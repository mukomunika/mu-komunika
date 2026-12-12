/* Dashboard & Laporan */
'use strict';
(() => {
  const OPEX_EXCL = ['Gaji karyawan', 'Kasbon karyawan', 'Pembelian stok'];

  /* ---------- beban toko (hanya laporan, tidak mengurangi laba) ----------
     Beban dicatat sebagai TARIF per periode (harian / bulanan / tahunan) lalu ditarik ke periode lain:
     tahunan ÷ 12 = bulanan, bulanan ÷ 30 = harian (dan sebaliknya). Mis. listrik 1.440.000/tahun
     → 120.000/bulan → 4.000/hari. Tarif baru untuk jenis yang sama menggantikan tarif lama mulai tanggalnya. */
  const BEBAN_DEF = ['Gaji', 'Makan', 'Listrik', 'Air', 'Wifi', 'Sampah', 'Beras', 'Admin aplikasi'];
  /* jenis beban: bawaan + jenis custom buatan owner + Lainnya */
  const bebanKat = () => [...BEBAN_DEF, ...((DB.settings && DB.settings.bebanKatCustom) || []), 'Lainnya'];
  const BEBAN_IC = { Gaji: '👷', Makan: '🍱', Listrik: '⚡', Air: '🚰', Wifi: '📶', Sampah: '🗑️', Beras: '🍚', 'Admin aplikasi': '📲', Lainnya: '•' };
  const PERIODE = { hari: 'Harian', bulan: 'Bulanan', tahun: 'Tahunan' };
  let bebanP = 'bulan', bebanTgl = '';
  const bebanRange = (p, ref) => (p === 'hari' ? [ref, ref] : p === 'bulan' ? [ref.slice(0, 7) + '-01', ref.slice(0, 7) + '-31'] : [ref.slice(0, 4) + '-01-01', ref.slice(0, 4) + '-12-31']);
  const keBulan = (n, p) => (p === 'tahun' ? n / 12 : p === 'hari' ? n * 30 : n);
  /* konversi nominal dari periode asal ke periode tujuan */
  App.bebanKonversi = (n, dari, ke) => { const b = keBulan(n, dari); return Math.round(ke === 'hari' ? b / 30 : ke === 'tahun' ? b * 12 : b); };
  const modeOf = (d1, d2) => (d1 === d2 ? 'hari' : d1.slice(5) === '01-01' && d2.slice(5) === '12-31' ? 'tahun' : d1.slice(8) === '01' && d2.slice(8) === '31' && d1.slice(0, 7) === d2.slice(0, 7) ? 'bulan' : 'rentang');
  /* tarif aktif per jenis beban untuk 1 outlet pada tanggal tertentu */
  App.bebanTarif = (outletId, tgl) => {
    const r = {};
    DB.beban.filter((x) => x.periode && x.outletId === outletId && (x.mulai || '') <= tgl).sort((a, b) => (a.mulai || '').localeCompare(b.mulai || '') || a.waktu.localeCompare(b.waktu)).forEach((x) => (r[x.kategori] = x));
    return r;
  };
  /* rekap beban per kategori untuk 1 outlet: tarif yang ditarik ke periode + catatan sekali bayar lama (semua diisi manual) */
  App.bebanRekap = (outletId, d1, d2, mode = modeOf(d1, d2)) => {
    const r = Object.fromEntries(bebanKat().map((k) => [k, 0]));
    const days = Math.round((new Date(d2 + 'T12:00:00') - new Date(d1 + 'T12:00:00')) / 864e5) + 1;
    Object.values(App.bebanTarif(outletId, d2)).forEach((x) => {
      const k = bebanKat().includes(x.kategori) ? x.kategori : 'Lainnya';
      r[k] += mode === 'rentang' ? Math.round((keBulan(x.nominal, x.periode) / 30) * days) : App.bebanKonversi(x.nominal, x.periode, mode);
    });
    const [a, b] = App.isoRange(d1, d2);
    DB.beban.forEach((x) => { if (!x.periode && x.outletId === outletId && x.waktu >= a && x.waktu <= b) r[bebanKat().includes(x.kategori) ? x.kategori : 'Lainnya'] += x.nominal; });
    return r;
  };
  App.formBeban = (outlet, done) => {
    const pilih = !outlet || outlet === 'all';
    App.modal('🧾 Atur beban toko', `<div class="alert">ℹ️ <div>Beban toko hanya untuk <b>laporan</b> — tidak mengurangi laba & tidak memotong saldo kas. Isi tarifnya sekali, sistem menarik ke harian / bulanan / tahunan otomatis.</div></div><div class="grid g2">
      ${pilih ? `<label class="f" style="grid-column:1/-1">Toko<select id="be-o">${App.outletsOf('all').map((o) => `<option value="${o.id}">${esc(o.nama)}</option>`).join('')}</select></label>` : ''}
      <label class="f">Jenis beban<select id="be-k">${bebanKat().map((k) => `<option>${esc(k)}</option>`).join('')}<option value="__new">＋ Jenis beban baru…</option></select><input id="be-new" class="hidden" style="margin-top:6px" placeholder="Nama jenis beban baru, mis. Sewa ruko"></label>
      <label class="f">Periode tarif<select id="be-p">${Object.entries(PERIODE).map(([v, n]) => `<option value="${v}" ${v === 'bulan' ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="f">Nominal<input id="be-n" data-money></label>
      <label class="f">Berlaku mulai<input id="be-d" type="date" value="${dstr().slice(0, 8)}01"></label>
      <label class="f" style="grid-column:1/-1">Keterangan<input id="be-ket" placeholder="mis. token listrik, wifi IndiHome"></label></div>
      <div class="summary-box" id="be-kv" style="margin-top:10px"></div>`, {
      foot: '<button class="btn primary" id="be-save">Simpan tarif</button>',
      onMount: (m, close) => {
        App.moneyInputs(m);
        const kv = () => { const n = num($('#be-n', m).value), p = $('#be-p', m).value; $('#be-kv', m).innerHTML = Object.entries(PERIODE).map(([v, nm]) => `<div class="ln"><span class="muted">${nm}</span><b>${rp(App.bebanKonversi(n, p, v))}</b></div>`).join(''); };
        m.addEventListener('input', kv); m.addEventListener('change', kv); kv();
        $('#be-k', m).addEventListener('change', (e) => { const nw = e.target.value === '__new'; $('#be-new', m).classList.toggle('hidden', !nw); if (nw) $('#be-new', m).focus(); });
        $('#be-save', m).onclick = () => {
          const nominal = num($('#be-n', m).value); if (!nominal) return toast('Isi nominal', 'bad');
          let kat = $('#be-k', m).value;
          if (kat === '__new') {
            kat = $('#be-new', m).value.trim().replace(/\s+/g, ' ');
            if (!kat) return toast('Isi nama jenis beban baru', 'bad');
            const ada = bebanKat().find((k) => k.toLowerCase() === kat.toLowerCase());
            if (ada) kat = ada; else { DB.settings.bebanKatCustom = [...(DB.settings.bebanKatCustom || []), kat]; App.log('jenis beban baru', kat); }
          }
          const x = { id: uid(), outletId: pilih ? $('#be-o', m).value : outlet, userId: App.user().id, waktu: new Date().toISOString(), mulai: $('#be-d', m).value || dstr(), periode: $('#be-p', m).value, kategori: kat, nominal, ket: $('#be-ket', m).value.trim() };
          DB.beban.push(x);
          App.log('beban toko', `${x.kategori} ${rp(nominal)}/${PERIODE[x.periode]} · ${App.outletName(x.outletId)}`); App.save(); close(); toast('Tarif beban disimpan', 'good'); done ? done() : App.render();
        };
      },
    });
  };
  /* kartu beban toko: harian / bulanan / tahunan (hasil tarikan), rincian per toko */
  const bebanCard = (outlet, canDel) => {
    const ref = bebanTgl || dstr();
    const [d1, d2] = bebanRange(bebanP, ref);
    const outs = App.outletsOf(outlet);
    const rek = outs.map((o) => App.bebanRekap(o.id, d1, d2, bebanP));
    const tot = (k) => sum(rek, (r) => r[k]);
    const grand = sum(bebanKat(), tot);
    const tarif = outs.flatMap((o) => Object.values(App.bebanTarif(o.id, d2)));
    const label = bebanP === 'hari' ? fmtTgl(ref) : bebanP === 'bulan' ? `${BULAN[+ref.slice(5, 7) - 1]} ${ref.slice(0, 4)}` : 'Tahun ' + ref.slice(0, 4);
    return `<div class="card" id="beban-card"><div class="card-head"><div class="ch-t"><span class="ch-ic">🧾</span><div><b class="ch-tt">Beban Toko</b><span class="ch-st">${PERIODE[bebanP]} · ${label}</span></div></div>
      <div class="row"><div class="seg">${Object.entries(PERIODE).map(([v, n]) => `<button type="button" class="${bebanP === v ? 'on' : ''}" data-bp="${v}">${n}</button>`).join('')}</div><input type="date" id="bp-d" value="${ref}" style="width:150px"><button class="btn primary sm" id="be-add">＋ Atur beban</button></div></div>
      <div class="tbl-wrap"><table class="t"><thead><tr><th>Jenis beban</th>${outs.map((o) => `<th class="num">${esc(o.nama.replace('MU Komunika ', ''))}</th>`).join('')}${outs.length > 1 ? '<th class="num">Total</th>' : ''}</tr></thead><tbody>
      ${bebanKat().map((k) => `<tr><td>${BEBAN_IC[k] || '🏷️'} ${esc(k)}${canDel && (DB.settings.bebanKatCustom || []).includes(k) && !DB.beban.some((x) => x.kategori === k) ? ` <button class="btn sm" style="padding:1px 7px" data-bkdel="${esc(k)}" title="Hapus jenis beban ini">×</button>` : ''}</td>${rek.map((r) => `<td class="num">${r[k] ? rp(r[k]) : '-'}</td>`).join('')}${outs.length > 1 ? `<td class="num"><b>${tot(k) ? rp(tot(k)) : '-'}</b></td>` : ''}</tr>`).join('')}
      </tbody><tfoot><tr><td>Total beban ${PERIODE[bebanP].toLowerCase()}</td>${rek.map((r) => `<td class="num">${rp(sum(bebanKat(), (k) => r[k]))}</td>`).join('')}${outs.length > 1 ? `<td class="num">${rp(grand)}</td>` : ''}</tr></tfoot></table></div>
      ${tarif.length ? `<h4 style="margin:14px 0 6px">Tarif aktif <span class="small muted">· nilai input & hasil tarikan</span></h4><div class="tbl-wrap"><table class="t"><thead><tr>${outs.length > 1 ? '<th>Toko</th>' : ''}<th>Jenis</th><th class="num">Tarif input</th><th class="num">Harian</th><th class="num">Bulanan</th><th class="num">Tahunan</th><th></th></tr></thead><tbody>${tarif.map((x) => `<tr>${outs.length > 1 ? `<td class="small">${esc(App.outletName(x.outletId).replace('MU Komunika ', ''))}</td>` : ''}<td>${BEBAN_IC[x.kategori] || ''} ${esc(x.kategori)}<div class="small muted">sejak ${fmtTgl(x.mulai)}${x.ket ? ' · ' + esc(x.ket) : ''}</div></td><td class="num">${rp(x.nominal)}<div class="small muted">${PERIODE[x.periode]}</div></td>${['hari', 'bulan', 'tahun'].map((p) => `<td class="num" style="${p === bebanP ? 'font-weight:800' : ''}">${rp(App.bebanKonversi(x.nominal, x.periode, p))}</td>`).join('')}<td>${canDel ? `<button class="btn sm danger" data-bdel="${x.id}" title="Hapus tarif">×</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="small muted">Belum ada tarif beban. Klik <b>Atur beban</b>, mis. Listrik 1.440.000 tahunan → otomatis 120.000/bulan → 4.000/hari.</p>'}
      <p class="small muted" style="margin:8px 0 0">Hanya laporan — tidak mengurangi laba di dashboard & laporan penjualan.</p></div>`;
  };
  const bindBeban = (el, outlet, rerender) => {
    $$('[data-bp]', el).forEach((b) => (b.onclick = () => { bebanP = b.dataset.bp; rerender(); }));
    const d = $('#bp-d', el); if (d) d.onchange = (e) => { bebanTgl = e.target.value; rerender(); };
    const add = $('#be-add', el); if (add) add.onclick = () => App.formBeban(outlet, rerender);
    $$('[data-bdel]', el).forEach((b) => (b.onclick = async () => { if (!(await App.ask('Hapus tarif beban ini?', { ok: 'Hapus', danger: true }))) return; DB.beban = DB.beban.filter((x) => x.id !== b.dataset.bdel); App.log('hapus beban', ''); App.save(); rerender(); }));
    $$('[data-bkdel]', el).forEach((b) => (b.onclick = () => { DB.settings.bebanKatCustom = (DB.settings.bebanKatCustom || []).filter((k) => k !== b.dataset.bkdel); App.log('hapus jenis beban', b.dataset.bkdel); App.save(); rerender(); }));
  };

  /* ---------- stok menipis per kategori per outlet ---------- */
  const stokMenipisCard = (outlet) => {
    const outs = App.outletsOf(outlet);
    const body = outs.map((o) => {
      const low = DB.barang.filter((b) => App.diOutlet(b, o.id) && App.stokStatus(b, o.id) !== 'aman' && !(b.induk && App.stokJual(b, o.id) > 0));
      const nH = low.filter((b) => App.stokStatus(b, o.id) === 'habis').length;
      const byK = groupBy(low, (b) => b.kat);
      return `<div class="low-out"><div class="row"><b>${esc(o.nama)}</b><span class="grow"></span><span class="badge st-habis">${nH} habis</span><span class="badge st-restock">${low.length - nH} menipis</span></div>
        ${Object.keys(byK).length ? Object.entries(byK).sort((x, y) => y[1].length - x[1].length).map(([k, ls]) => `<div class="low-kat"><div class="lk-h" style="color:${katWarna(k)}">● ${esc(katNama(k))} <span class="small muted">(${ls.length})</span></div><div class="low-chips">${ls.sort((x, y) => (x.stok[o.id] || 0) - (y.stok[o.id] || 0)).map((b) => { const h = App.stokStatus(b, o.id) === 'habis'; return `<span class="low-chip ${h ? 'habis' : 'tipis'}">${esc(b.nama)} <b>${h ? 'HABIS' : 'sisa ' + (b.stok[o.id] || 0)}</b></span>`; }).join('')}</div></div>`).join('') : '<p class="muted small">Semua stok aman 👍</p>'}</div>`;
    }).join('');
    return `<div class="card"><div class="card-head"><h3>📦 Stok habis & menipis</h3><div class="row small"><span class="low-chip habis">Habis</span><span class="low-chip tipis">Menipis (≤ minimum)</span>${App.can('stok') ? '<a class="btn sm" href="#stok">Inventory →</a>' : ''}</div></div><div class="low-grid">${body}</div></div>`;
  };

  /* ---------- mesin laporan ---------- */
  App.report = (f) => {
    const [a, b] = App.isoRange(f.d1, f.d2);
    const trx = DB.transaksi.filter((t) => t.status !== 'batal' && t.waktu >= a && t.waktu <= b && App.inScope(t.outletId, f.outlet)
      && (!f.kasir || t.kasirId === f.kasir) && (!f.kanal || t.kanalMasuk === f.kanal || t.kanalKeluar === f.kanal || t.serverId === f.kanal)
      && (!f.menus || !f.menus.length || f.menus.includes(t.menu)));
    const lines = [];
    trx.forEach((t) => App.lines(t).forEach((l) => { if (!f.kats || !f.kats.length || f.kats.includes(l.kat)) lines.push({ ...l, t }); }));
    const peng = DB.pengeluaran.filter((p) => p.waktu >= a && p.waktu <= b && App.inScope(p.outletId, f.outlet));
    return { trx: [...new Set(lines.map((l) => l.t))], lines, peng, a, b };
  };
  const periodKey = (iso, g) => {
    const d = new Date(iso);
    if (g === 'bulan') return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
    if (g === 'minggu') { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return dstr(x); }
    return dstr(d);
  };
  const periodList = (d1, d2, g) => {
    const out = []; let cur = d1;
    while (cur <= d2) { const k = periodKey(cur + 'T12:00:00', g); if (!out.includes(k)) out.push(k); cur = addDays(cur, 1); }
    return out;
  };
  const periodLabel = (k, g) => (g === 'bulan' ? `${BULAN[+k.slice(5) - 1].slice(0, 3)} ${k.slice(2, 4)}` : g === 'minggu' ? 'mg ' + k.slice(8) + '/' + k.slice(5, 7) : k.slice(8) + '/' + k.slice(5, 7));
  App.gajiBeban = (outlet, d1, d2) => {
    let tot = 0;
    DB.users.filter((u) => u.role !== 'owner' && App.inScope(u.outletId, outlet)).forEach((u) => {
      DB.absensi.forEach((r) => { if (r.userId === u.id && !r.pending && ['hadir', 'telat'].includes(r.status) && r.tanggal >= d1 && r.tanggal <= d2) tot += u.gajiHarian + u.makanHarian; });
      DB.bonus.forEach((x) => { if (x.userId === u.id && x.tanggal >= d1 && x.tanggal <= d2) tot += x.nominal; });
    });
    return tot;
  };

  /* =================== DASHBOARD =================== */
  App.views.dashboard = (el) => {
    const u = App.user();
    if (!App.can('dashboard')) return kasirDash(el, u);
    const outlet = App.outletId();
    const today = dstr();
    const R = App.report({ d1: today, d2: today, outlet });
    const Ry = App.report({ d1: addDays(today, -1), d2: addDays(today, -1), outlet });
    const labaH = sum(R.lines, (l) => l.laba), labaY = sum(Ry.lines, (l) => l.laba);
    const ym = today.slice(0, 7);
    const Rm = App.report({ d1: ym + '-01', d2: today, outlet });
    const byKat = groupBy(R.lines, (l) => l.kat);
    const d30 = addDays(today, -29);
    const R30 = App.report({ d1: d30, d2: today, outlet });
    const per = groupBy(R30.lines, (l) => dstr(new Date(l.t.waktu)));
    const series = periodList(d30, today, 'hari').map((k) => { const v = {}; (per[k] || []).forEach((l) => (v[l.kat] = (v[l.kat] || 0) + l.laba)); return { label: fmtTgl(k), short: k.slice(8), values: v }; });
    /* peringatan */
    const outs = App.outletsOf(outlet);
    const alerts = [];
    outs.forEach((o) => {
      const { saldo, shift } = App.saldoNow(o.id);
      if (!shift || shift.status !== 'open') alerts.push(['warn', `${o.nama}: kas belum dibuka hari ini.`]);
      App.kanalAktif().filter((k) => k.tipe === 'server').forEach((k) => { const v = saldo[k.id] || 0; if (v > 0 && v < 300000) alerts.push(['warn', `${o.nama}: saldo ${k.nama} tinggal ${rp(v)}.`]); });
      const low = DB.barang.filter((b) => App.diOutlet(b, o.id) && (b.stok[o.id] || 0) <= b.min).length;
      if (low) alerts.push(['warn', `${o.nama}: ${low} barang perlu restock. <a href="#stok">Lihat</a>`]);
      const belum = DB.users.filter((x) => x.role !== 'owner' && x.aktif && x.outletId === o.id && !DB.absensi.some((a) => a.userId === x.id && a.tanggal === today));
      if (belum.length && new Date().getHours() >= 9) alerts.push(['warn', `${o.nama}: belum absen — ${belum.map((x) => esc(x.nama)).join(', ')}.`]);
    });
    const tinjau = DB.shifts.filter((s) => s.status === 'closed' && s.selisih && !s.approval && App.inOutlet(s.outletId));
    if (tinjau.length) alerts.push(['bad', `${tinjau.length} tutup kas dengan selisih perlu ditinjau. <a href="#kas">Tinjau</a>`]);
    const ajuan = DB.transaksi.filter((t) => t.ajuanBatal && t.status !== 'batal' && App.inOutlet(t.outletId));
    if (ajuan.length) alerts.push(['bad', `${ajuan.length} pengajuan batal transaksi menunggu. <a href="#laporan">Lihat</a>`]);
    /* data lokal hanya ada di browser ini: ingatkan owner untuk backup rutin */
    if (!(App.cloud && App.cloud.on) && App.user().role === 'owner') { const lb = DB.settings.lastBackup; const hari = lb ? Math.floor((Date.now() - new Date(lb)) / 864e5) : null; if (hari === null || hari >= 3) alerts.push(['bad', `💾 Data toko hanya tersimpan di browser ini${hari === null ? ' dan <b>belum pernah dibackup</b>' : ` — backup terakhir <b>${hari} hari lalu</b>`}. Bila data browser terhapus, karyawan, PIN &amp; transaksi ikut hilang. <a href="#" onclick="App.unduhBackup().then(() => App.render()); return false">Unduh backup sekarang</a>`]); }
    const izin = DB.absensi.filter((a) => a.pending && App.inOutlet(a.outletId));
    if (izin.length) alerts.push(['warn', `${izin.length} pengajuan izin menunggu. <a href="#absensi">Lihat</a>`]);

    el.innerHTML = `<div class="card-head"><h1>Dashboard · ${esc(App.outletName(outlet))}</h1><span class="muted">${HARI[new Date().getDay()]}, ${fmtTgl(new Date().toISOString())}</span></div>
      <div class="grid g4" style="margin-bottom:16px">
        <div class="stat hl"><div class="lbl">Laba hari ini</div><div class="val">${rp(labaH)}</div><div class="sub">${labaY ? (labaH >= labaY ? '▲ ' : '▼ ') + rp(Math.abs(labaH - labaY)) + ' vs kemarin' : ''}</div></div>
        <div class="stat"><div class="lbl">Nilai transaksi hari ini</div><div class="val">${rp(sum(R.lines, (l) => l.omzet))}</div><div class="sub">${R.trx.length} transaksi</div></div>
        <div class="stat"><div class="lbl">Laba bulan ini</div><div class="val">${rp(sum(Rm.lines, (l) => l.laba))}</div><div class="sub">${Rm.trx.length} transaksi</div></div>
        <div class="stat"><div class="lbl">Pengeluaran hari ini</div><div class="val">${rp(sum(R.peng.filter((p) => !OPEX_EXCL.includes(p.kategori)), (p) => p.nominal))}</div><div class="sub">${App.user().role === 'owner' ? 'Beban toko hari ini: ' + rp(sum(outs, (o) => sum(Object.values(App.bebanRekap(o.id, today, today))))) : ''}</div></div>
      </div>
      <div class="grid g6" style="margin-bottom:16px">${KATEGORI.map((k) => `<div class="stat" style="border-top:3px solid ${k.warna}"><div class="lbl">${k.nama}</div><div class="val" style="font-size:17px">${rp(sum(byKat[k.id] || [], (l) => l.laba))}</div><div class="sub">${(byKat[k.id] || []).length} trx hari ini</div></div>`).join('')}</div>
      ${alerts.length ? `<div class="card"><h3>Perlu perhatian</h3>${alerts.map(([c, m]) => `<div class="alert ${c}">${c === 'bad' ? '⛔' : '⚠️'} <div>${m}</div></div>`).join('')}</div>` : ''}
      ${stokMenipisCard(outlet)}
      <div class="card"><div class="card-head"><h3>Laba 30 hari terakhir per kategori</h3><a class="btn sm" href="#laporan">Laporan lengkap →</a></div>${App.barChart(series, KATEGORI)}</div>
      ${App.user().role === 'owner' ? bebanCard(outlet, true) : ''}
      <div class="grid g2">${outs.map((o) => { const { saldo } = App.saldoNow(o.id); const ks = App.kanalAktif().filter((k) => saldo[k.id]); return `<div class="card"><h3>Saldo · ${esc(o.nama)}</h3><table class="t"><tbody>${ks.map((k) => `<tr><td>${esc(k.nama)}</td><td class="num">${rp(saldo[k.id])}</td></tr>`).join('') || '<tr><td class="muted">Belum ada data kas.</td></tr>'}</tbody><tfoot><tr><td>Total</td><td class="num">${rp(sum(ks, (k) => saldo[k.id]))}</td></tr></tfoot></table></div>`; }).join('')}</div>`;
    bindBeban(el, outlet, () => App.views.dashboard(el));
  };

  function kasirDash(el, u) {
    const today = dstr();
    const R = App.report({ d1: today, d2: today, outlet: u.outletId, kasir: u.id });
    const abs = DB.absensi.find((a) => a.userId === u.id && a.tanggal === today);
    const sh = App.openShift(u.outletId);
    const g = App.hitungGaji(u, today.slice(0, 7), today);
    el.innerHTML = `<h1>Halo, ${esc(u.nama)} 👋</h1>
      <div class="grid g4" style="margin-bottom:16px">
        <div class="stat hl"><div class="lbl">Transaksi saya hari ini</div><div class="val">${R.trx.length}</div><div class="sub">${rp(sum(R.lines, (l) => l.omzet))}</div></div>
        <div class="stat"><div class="lbl">Absensi</div><div class="val" style="font-size:16px">${abs ? (abs.masuk ? 'Masuk ' + tstr(new Date(abs.masuk)) : abs.status) : 'Belum absen'}</div><div class="sub"><a href="#absensi">Buka absensi</a></div></div>
        <div class="stat"><div class="lbl">Kas outlet</div><div class="val" style="font-size:16px">${sh ? 'Terbuka' : 'Belum dibuka'}</div><div class="sub"><a href="#kas">Buka kas</a></div></div>
        <div class="stat"><div class="lbl">Hari hadir bulan ini</div><div class="val">${g.hadir} hari</div><div class="sub"><a href="#absensi">Lihat absensi</a></div></div>
      </div>
      <div class="row" style="margin-bottom:16px"><a class="btn primary" href="#pos">🧾 Mulai transaksi</a><a class="btn" href="#ai">🤖 Tanya asisten AI</a></div>
      ${stokMenipisCard(u.outletId)}
      `;
    bindBeban(el, u.outletId, () => kasirDash(el, u));
  }

  /* =================== LAPORAN =================== */
  const F = { preset: 'hari', d1: '', d2: '', outlet: null, kats: [], menus: [], kasir: '', kanal: '', group: 'hari', tab: 'harian' };
  const presets = [['hari', 'Hari ini'], ['kemarin', 'Kemarin'], ['7', '7 hari'], ['30', '30 hari'], ['bulan', 'Bulan ini'], ['bulanlalu', 'Bulan lalu'], ['tahun', 'Tahun ini'], ['custom', 'Pilih tanggal']];
  const applyPreset = () => {
    const t = dstr();
    const p = F.preset;
    if (p === 'hari') { F.d1 = F.d2 = t; }
    else if (p === 'kemarin') { F.d1 = F.d2 = addDays(t, -1); }
    else if (p === '7') { F.d1 = addDays(t, -6); F.d2 = t; }
    else if (p === '30') { F.d1 = addDays(t, -29); F.d2 = t; }
    else if (p === 'bulan') { F.d1 = t.slice(0, 7) + '-01'; F.d2 = t; }
    else if (p === 'bulanlalu') { const d = new Date(t.slice(0, 7) + '-01T12:00'); d.setDate(0); F.d2 = dstr(d); F.d1 = F.d2.slice(0, 7) + '-01'; }
    else if (p === 'tahun') { F.d1 = t.slice(0, 4) + '-01-01'; F.d2 = t; }
  };

  App.views.laporan = (el) => {
    if (!F.d1) applyPreset();
    if (App.cloud && App.cloud.on && App.cloud.loadedFrom && F.d1 < App.cloud.loadedFrom) {
      el.innerHTML = `<div class="card"><p>⏳ Mengambil data ${fmtTgl(F.d1)} – ${fmtTgl(App.cloud.loadedFrom)} dari cloud…</p></div>`;
      App.cloud.ensureRange(F.d1).then(() => App.views.laporan(el)).catch((e) => (el.innerHTML = `<div class="alert bad">Gagal mengambil data lama: ${esc(e.message)}</div>`));
      return;
    }
    if (!F.outlet || (App.user().role !== 'owner')) F.outlet = App.outletId();
    const owner = App.user().role === 'owner';
    const R = App.report(F);
    const laba = sum(R.lines, (l) => l.laba), omzet = sum(R.lines, (l) => l.omzet);
    const omzetJasa = sum(R.lines, (l) => (l.kat === 'admin' ? (l.t && l.t.admin) || 0 : l.omzet));
    const opex = sum(R.peng.filter((p) => !OPEX_EXCL.includes(p.kategori)), (p) => p.nominal);
    const filtered = F.kats.length || F.menus.length || F.kasir || F.kanal;
    const gaji = owner && !filtered ? App.gajiBeban(F.outlet, F.d1, F.d2) : 0;
    const kasirs = DB.users.filter((u) => u.role !== 'owner' && App.inScope(u.outletId, F.outlet));
    el.innerHTML = `<div class="card-head"><h1>Laporan Penjualan</h1><div class="row"><button class="btn c-green" id="x-prof" title="Omset, modal &amp; profit untuk rentang tanggal">${App.ic('chart', 15)} Omset &amp; profit</button><button class="btn c-wa" id="x-wah" title="Laporan harian tanggal ${esc(F.d2)} sebagai gambar">${App.ic('whatsapp', 15)} Laporan harian (WA)</button><button class="btn c-wa" id="x-war" title="Rincian per kategori untuk rentang tanggal">${App.ic('file', 15)} Dokumen resmi (WA)</button><button class="btn" id="x-csv">⬇️ Excel</button><button class="btn primary" id="x-print" title="Lihat rekap dulu, lalu simpan PDF / cetak">📄 Lihat Rekap PDF</button></div></div>
      <div class="card">
        <div class="chips" style="margin-bottom:10px">${presets.map(([k, n]) => `<span class="chip ${F.preset === k ? 'on' : ''}" data-pre="${k}">${n}</span>`).join('')}</div>
        <div class="grid g6">
          <label class="f">Dari<input type="date" id="f-d1" value="${F.d1}"></label>
          <label class="f">Sampai<input type="date" id="f-d2" value="${F.d2}"></label>
          ${owner ? `<label class="f">Outlet<select id="f-o"><option value="all">Semua outlet</option>${App.outletsOf('all').map((o) => `<option value="${o.id}" ${F.outlet === o.id ? 'selected' : ''}>${esc(o.nama)}</option>`).join('')}</select></label>` : ''}
          <label class="f">Kasir<select id="f-k"><option value="">Semua kasir</option>${kasirs.map((u) => `<option value="${u.id}" ${F.kasir === u.id ? 'selected' : ''}>${esc(u.nama)}</option>`).join('')}</select></label>
          <label class="f">Kanal / server<select id="f-kn"><option value="">Semua kanal</option>${App.kanalAktif().map((k) => `<option value="${k.id}" ${F.kanal === k.id ? 'selected' : ''}>${esc(k.nama)}</option>`).join('')}</select></label>
          <label class="f">Tren per<select id="f-g">${[['hari', 'Hari'], ['minggu', 'Minggu'], ['bulan', 'Bulan']].map(([v, n]) => `<option value="${v}" ${F.group === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        </div>
        <div style="margin-top:10px"><span class="small muted">Kategori:</span> <span class="chips" style="display:inline-flex">${KATEGORI.map((k) => `<span class="chip ${F.kats.includes(k.id) ? 'on' : ''}" data-kat="${k.id}">${k.nama}</span>`).join('')}</span></div>
        <div style="margin-top:8px"><span class="small muted">Menu:</span> <span class="chips" style="display:inline-flex">${MENU_AKTIF().map((m) => `<span class="chip ${F.menus.includes(m.id) ? 'on' : ''}" data-menu="${m.id}">${m.ic} ${m.nama}</span>`).join('')}</span>
        ${filtered ? ' <button class="btn sm" id="f-reset">Reset filter</button>' : ''}</div>
      </div>
      <div class="lp-cards">
        <div class="lp-c om"><span>Total omset</span><b>${rp(omzetJasa)}</b><i>${fmtNum(R.trx.length)} transaksi · BRILink dihitung dari jasa admin</i></div>
        <div class="lp-c md"><span>Total modal</span><b>${rp(omzetJasa - laba)}</b><i>HPP barang, saldo server, potongan bank</i></div>
        <div class="lp-c pf"><span>Total profit</span><b>${rp(laba)}</b><i>Margin ${omzetJasa ? Math.round((laba / omzetJasa) * 100) : 0}% dari omset</i></div>
      </div>
      <div class="grid ${owner && !filtered ? 'g4' : 'g2'}" style="margin-bottom:16px">
        <div class="stat"><div class="lbl">Nilai transaksi (termasuk nominal transfer)</div><div class="val">${rp(omzet)}</div></div>
        <div class="stat"><div class="lbl">Pengeluaran operasional</div><div class="val">${rp(opex)}</div></div>
        ${owner && !filtered ? `<div class="stat"><div class="lbl">Beban gaji (harian)</div><div class="val">${rp(gaji)}</div></div><div class="stat" style="border-color:var(--primary)"><div class="lbl">Laba bersih</div><div class="val">${rp(laba - opex - gaji)}</div></div>` : ''}
      </div>
      <div class="card"><div class="card-head"><div class="chips">${[['harian', '📅 Harian & per kategori'], ['aset', '🏦 Bank · E-Wallet · Server'], ['kategori', 'Per kategori'], ['menu', 'Per menu'], ['tren', 'Tren'], ['kasir', 'Per kasir'], ['kanal', 'Per kanal'], ['produk', 'Per produk'], ['detail', 'Detail transaksi'], ['pengeluaran', 'Pengeluaran']].map(([k, n]) => `<span class="chip ${F.tab === k ? 'on' : ''}" data-tab="${k}">${n}</span>`).join('')}</div><span class="muted small">${fmtTgl(F.d1)} – ${fmtTgl(F.d2)} · ${esc(App.outletName(F.outlet))}</span></div><div id="rep"></div></div>`;
    renderTab($('#rep', el), R, laba);
    $('#x-wah', el).onclick = () => App.kirimHarian(F.outlet, F.d2);
    $('#x-prof', el).onclick = () => App.kirimProfit(F.outlet, F.d1, F.d2);
    $('#x-war', el).onclick = () => App.kirimResmi(F.outlet, F.d1, F.d2);
    /* binding */
    $$('[data-pre]', el).forEach((c) => (c.onclick = () => { F.preset = c.dataset.pre; applyPreset(); App.views.laporan(el); }));
    $('#f-d1', el).onchange = (e) => { F.d1 = e.target.value; F.preset = 'custom'; App.views.laporan(el); };
    $('#f-d2', el).onchange = (e) => { F.d2 = e.target.value; F.preset = 'custom'; App.views.laporan(el); };
    if ($('#f-o', el)) $('#f-o', el).onchange = (e) => { F.outlet = e.target.value; F.kasir = ''; App.views.laporan(el); };
    $('#f-k', el).onchange = (e) => { F.kasir = e.target.value; App.views.laporan(el); };
    $('#f-kn', el).onchange = (e) => { F.kanal = e.target.value; App.views.laporan(el); };
    $('#f-g', el).onchange = (e) => { F.group = e.target.value; F.tab = 'tren'; App.views.laporan(el); };
    $$('[data-kat]', el).forEach((c) => (c.onclick = () => { const k = c.dataset.kat; F.kats = F.kats.includes(k) ? F.kats.filter((x) => x !== k) : [...F.kats, k]; App.views.laporan(el); }));
    $$('[data-menu]', el).forEach((c) => (c.onclick = () => { const k = c.dataset.menu; F.menus = F.menus.includes(k) ? F.menus.filter((x) => x !== k) : [...F.menus, k]; App.views.laporan(el); }));
    $$('[data-tab]', el).forEach((c) => (c.onclick = () => { F.tab = c.dataset.tab; App.views.laporan(el); }));
    if ($('#f-reset', el)) $('#f-reset', el).onclick = () => { F.kats = []; F.menus = []; F.kasir = ''; F.kanal = ''; App.views.laporan(el); };
    $('#x-csv', el).onclick = () => exportCSV(R);
    /* PDF: isi & format laporan seperti sebelumnya (tab yang sedang dibuka), dipratinjau dulu lalu Simpan PDF / Cetak */
    const tabNama = { harian: 'LAPORAN HARIAN & PER KATEGORI', aset: 'LAPORAN BANK, E-WALLET & SERVER PULSA', detail: 'RIWAYAT TRANSAKSI' }[F.tab] || 'LAPORAN PENJUALAN';
    $('#x-print', el).onclick = () => {
      const isi = F.tab === 'harian' ? $('#rep', el).innerHTML : $('#rep', el).innerHTML.replace(/<div class="bars"[\s\S]*?<\/div><div class="bar-x">[\s\S]*?<\/div>/, '');
      const html = `<div class="rk rkL"><style>${App.CSS_LAP}</style>
        <div class="rkL-h"><img src="${App.logoOf(F.outlet)}" alt=""><div><b>${tabNama} — ${esc(App.outletName(F.outlet).toUpperCase())}</b><span>${fmtTgl(F.d1)} – ${fmtTgl(F.d2)}${F.kats.length ? ' · Kategori: ' + F.kats.map(katNama).join(', ') : ''}${F.menus.length ? ' · Menu: ' + F.menus.map((m) => menuById(m).nama).join(', ') : ''}${F.kasir ? ' · Kasir: ' + esc(App.userName(F.kasir)) : ''}${F.kanal ? ' · Kanal: ' + esc(App.kanalNama(F.kanal)) : ''}</span></div></div>
        <p class="rkL-s">Transaksi: <b>${fmtNum(R.trx.length)}</b> · Nilai: <b>${rp(omzet)}</b> · Laba (net): <b>${rp(laba)}</b> · Pengeluaran: <b>${rp(opex)}</b>${owner && !filtered ? ` · Beban gaji: <b>${rp(gaji)}</b> · Laba bersih: <b>${rp(laba - opex - gaji)}</b>` : ''}</p>
        ${isi}
        <p class="rkL-f">Dicetak ${fmtTglJam(new Date().toISOString())} oleh ${esc(App.user().nama)}</p></div>`;
      const nama = `Laporan_Penjualan_${F.d1}${F.d2 !== F.d1 ? '_sd_' + F.d2 : ''}`;
      App.pratinjauRekap(async () => html, F.outlet, F.d1, F.d2, nama, 'Laporan Penjualan');
    };
  };

  /* ---------- donut SVG (ikut tercetak ke PDF) ---------- */
  App.donut = (parts, { size = 170, label = '' } = {}) => {
    const tot = sum(parts, (p) => Math.max(0, p.v));
    const r = 60, c = 2 * Math.PI * r;
    let off = 0;
    const segs = tot ? parts.filter((p) => p.v > 0).map((p) => { const len = (p.v / tot) * c; const s = `<circle r="${r}" cx="80" cy="80" fill="none" stroke="${p.warna}" stroke-width="26" stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-off}"><title>${esc(p.nama)}: ${rp(p.v)} (${((p.v / tot) * 100).toFixed(1)}%)</title></circle>`; off += len; return s; }).join('') : `<circle r="${r}" cx="80" cy="80" fill="none" stroke="#ddd" stroke-width="26"/>`;
    return `<div class="donut-wrap"><svg viewBox="0 0 160 160" width="${size}" height="${size}" style="transform:rotate(-90deg)">${segs}</svg><div class="donut-c"><span class="small muted">${esc(label)}</span><b>${rp(tot)}</b></div></div>
      <div class="legend col">${parts.filter((p) => p.v).map((p) => `<span><i style="background:${p.warna}"></i>${esc(p.nama)} <b>${rp(p.v)}</b> <span class="muted">${tot ? ((p.v / tot) * 100).toFixed(0) : 0}%</span></span>`).join('')}</div>`;
  };
  /* kanal aset (bank / e-wallet / server) yang dipakai sebuah transaksi */
  App.kanalAsetTrx = (t) => {
    if (['transfer', 'setor'].includes(t.menu)) return t.kanalKeluar;
    if (t.menu === 'ewallet') return t.sumber === 'server' ? t.serverId || t.kanalKeluar : t.kanalKeluar;
    if (['tarik', 'gestun'].includes(t.menu)) return t.kanalMasuk;
    if (['pulsa', 'paket', 'token', 'tagihan', 'voucher'].includes(t.menu)) return t.serverId;
    return null;
  };

  const aggTable = (rows, title, laba) => `<div class="tbl-wrap"><table class="t"><thead><tr><th>${title}</th><th class="num">Transaksi / qty</th><th class="num">Nilai transaksi</th><th class="num">Laba</th><th class="num">% laba</th><th style="width:22%"></th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${r.ic || ''} ${esc(r.nama)}</td><td class="num">${fmtNum(r.n)}</td><td class="num">${rp(r.omzet)}</td><td class="num"><b>${rp(r.laba)}</b></td><td class="num">${laba ? ((r.laba / laba) * 100).toFixed(1) : 0}%</td><td><div class="hbar" style="width:${laba ? Math.max(1, (r.laba / Math.max(...rows.map((x) => x.laba), 1)) * 100) : 0}%;background:${r.warna || 'var(--primary)'}"></div></td></tr>`).join('') || '<tr><td colspan="6" class="muted">Tidak ada data untuk filter ini.</td></tr>'}
    </tbody><tfoot><tr><td>Total</td><td class="num">${fmtNum(sum(rows, (r) => r.n))}</td><td class="num">${rp(sum(rows, (r) => r.omzet))}</td><td class="num">${rp(sum(rows, (r) => r.laba))}</td><td class="num">100%</td><td></td></tr></tfoot></table></div>`;
  const agg = (lines, keyF, metaF) => Object.entries(groupBy(lines, keyF)).map(([k, ls]) => ({ key: k, ...metaF(k, ls), n: sum(ls, (l) => l.qty || 1), omzet: sum(ls, (l) => l.omzet), laba: sum(ls, (l) => l.laba) })).sort((a, b) => b.laba - a.laba);

  function renderTab(box, R, laba) {
    const L = R.lines;
    const showModal = App.can('laporan');
    if (F.tab === 'harian') {
      const keys = KATEGORI.filter((k) => L.some((l) => l.kat === k.id));
      const byK = groupBy(L, (l) => l.kat);
      const oneDay = F.d1 === F.d2;
      /* tren: per jam untuk 1 hari, per hari untuk rentang */
      let series;
      if (oneDay) {
        const per = groupBy(L, (l) => new Date(l.t.waktu).getHours());
        const hs = Object.keys(per).map(Number);
        const h0 = Math.min(7, ...hs), h1 = Math.max(21, ...hs);
        series = []; for (let h = h0; h <= h1; h++) { const v = {}; (per[h] || []).forEach((l) => (v[l.kat] = (v[l.kat] || 0) + l.laba)); series.push({ label: `Jam ${pad(h)}:00`, short: pad(h), values: v }); }
      } else {
        const per = groupBy(L, (l) => periodKey(l.t.waktu, 'hari'));
        series = periodList(F.d1, F.d2, 'hari').map((k) => { const v = {}; (per[k] || []).forEach((l) => (v[l.kat] = (v[l.kat] || 0) + l.laba)); return { label: fmtTgl(k), short: k.slice(8), values: v }; });
      }
      const maxL = Math.max(1, ...keys.map((k) => sum(byK[k.id] || [], (l) => l.laba)));
      const detailTrx = (k) => {
        const ls = (byK[k.id] || []).slice().sort((a, b) => a.t.waktu.localeCompare(b.t.waktu));
        return `<div class="kat-sec" style="--kc:${k.warna}"><div class="kat-sec-h"><b>${esc(k.nama)}</b><span class="small muted">${new Set(ls.map((l) => l.t)).size} transaksi · nilai ${rp(sum(ls, (l) => l.omzet))}</span><span class="grow"></span><b>Laba ${rp(sum(ls, (l) => l.laba))}</b></div>
          <div class="tbl-wrap"><table class="t"><thead><tr><th>Waktu</th><th>No</th><th>Menu</th><th>Keterangan</th><th class="num">Qty</th><th class="num">Nilai</th>${showModal ? '<th class="num">Modal / potongan</th>' : ''}<th class="num">Laba</th></tr></thead><tbody>
          ${ls.map((l) => `<tr><td class="small">${oneDay ? tstr(new Date(l.t.waktu)) : fmtTglJam(l.t.waktu)}</td><td class="small">${esc(l.t.no)}</td><td>${esc(menuById(l.t.menu).nama)}</td><td class="small">${esc(ITEM_MENU.includes(l.t.menu) ? (l.t.items || []).filter((i) => i.kat === l.kat).map((i) => i.nama + '×' + i.qty).join(', ') : App.trxKet(l.t))}</td><td class="num">${l.qty || 1}</td><td class="num">${fmtNum(l.omzet)}</td>${showModal ? `<td class="num">${fmtNum(ITEM_MENU.includes(l.t.menu) ? l.omzet - l.laba : (l.t.modal || 0))}</td>` : ''}<td class="num"><b>${fmtNum(l.laba)}</b></td></tr>`).join('')}
          </tbody><tfoot><tr><td colspan="4">Subtotal ${esc(k.nama)}</td><td class="num">${fmtNum(sum(ls, (l) => l.qty || 1))}</td><td class="num">${fmtNum(sum(ls, (l) => l.omzet))}</td>${showModal ? '<td></td>' : ''}<td class="num">${rp(sum(ls, (l) => l.laba))}</td></tr></tfoot></table></div></div>`;
      };
      box.innerHTML = !L.length ? '<p class="muted">Tidak ada transaksi pada periode ini.</p>' : `<div class="grid g2">
          <div><h3>Komposisi nilai transaksi</h3><div class="donut-box">${App.donut(keys.map((k) => ({ nama: k.nama, warna: k.warna, v: sum(byK[k.id], (l) => l.omzet) })), { label: 'Nilai' })}</div></div>
          <div><h3>Laba per kategori</h3>${keys.map((k) => { const v = sum(byK[k.id], (l) => l.laba); return `<div class="hb-row"><span>${esc(k.nama)}</span><div class="hb-track"><div class="hbar" style="width:${Math.max(2, (Math.max(0, v) / maxL) * 100)}%;background:${k.warna}"></div></div><b>${rp(v)}</b></div>`; }).join('')}
            <div class="hb-row tot"><span>Total laba</span><span></span><b>${rp(laba)}</b></div></div></div>
        <h3 style="margin-top:16px">${oneDay ? 'Laba per jam' : 'Laba per hari'} (per kategori)</h3>${App.barChart(series, keys, { h: 180 })}
        <h3 style="margin-top:18px">Rincian transaksi per kategori</h3>${keys.map(detailTrx).join('')}`;
      return;
    }
    if (F.tab === 'aset') {
      const rows = R.trx.map((t) => ({ t, k: App.kanalAsetTrx(t) })).filter((x) => x.k).map((x) => ({ ...x, kn: App.kanal(x.k), g: App.grupKanal(App.kanal(x.k)) }));
      const grup = ['bank', 'ewallet', 'server'];
      const pend = (t) => (['pulsa', 'paket', 'token', 'voucher'].includes(t.menu) ? t.total : t.admin);
      const pot = (t) => (t.biayaServer || 0) + (t.biayaBank || 0);
      const totG = (g) => rows.filter((r) => r.g === g);
      box.innerHTML = `<div class="grid g4" style="margin-bottom:14px">${grup.map((g) => { const rs = totG(g); return `<div class="stat" style="border-top:4px solid ${GRUP_ASET[g].warna}"><div class="lbl" style="color:${GRUP_ASET[g].warna}">${GRUP_ASET[g].ic} ${GRUP_ASET[g].nama}</div><div class="val">${rp(sum(rs, (r) => r.t.laba))}</div><div class="sub">${rs.length} trx · nominal ${rp(sum(rs, (r) => r.t.nominal))} · potongan ${rp(sum(rs, (r) => pot(r.t)))}</div></div>`; }).join('')}
          <div class="stat hl"><div class="lbl">Total net profit</div><div class="val">${rp(sum(rows, (r) => r.t.laba))}</div><div class="sub">${rows.length} transaksi · sudah dipotong admin bank/server</div></div></div>
        ${grup.map((g) => { const rs = totG(g); if (!rs.length) return ''; const byKn = groupBy(rs, (r) => r.k); return `<h3 class="aset-h" style="color:${GRUP_ASET[g].warna}">${GRUP_ASET[g].ic} ${GRUP_ASET[g].nama}</h3>${Object.entries(byKn).map(([kid, ls]) => `<div class="kat-sec" style="--kc:${GRUP_ASET[g].warna}"><div class="kat-sec-h"><b>${esc(App.kanalNama(kid))}</b><span class="small muted">${ls.length} transaksi</span><span class="grow"></span><b>Net profit ${rp(sum(ls, (r) => r.t.laba))}</b></div>
          <div class="tbl-wrap"><table class="t"><thead><tr><th>Waktu</th><th>No</th><th>Jenis</th><th>Keterangan</th><th class="num">Nominal</th><th class="num">Admin / jual</th><th class="num">Modal / potongan</th><th class="num">Net profit</th></tr></thead><tbody>
          ${ls.sort((a, b) => a.t.waktu.localeCompare(b.t.waktu)).map(({ t }) => `<tr><td class="small">${fmtTglJam(t.waktu)}</td><td class="small">${esc(t.no)}</td><td>${esc(menuById(t.menu).nama)}${t.adminVia ? `<div class="small muted">admin ${esc(App.viaNama(t).toLowerCase())}</div>` : ''}</td><td class="small">${esc(App.trxKet(t))}</td><td class="num">${fmtNum(t.nominal)}</td><td class="num">${fmtNum(pend(t))}</td><td class="num">${['pulsa', 'paket', 'token', 'voucher', 'tagihan'].includes(t.menu) ? fmtNum(t.modal) : pot(t) ? '-' + fmtNum(pot(t)) : '-'}</td><td class="num"><b class="${t.laba < 0 ? 'neg' : ''}">${fmtNum(t.laba)}</b></td></tr>`).join('')}
          </tbody><tfoot><tr><td colspan="4">Total ${esc(App.kanalNama(kid))}</td><td class="num">${fmtNum(sum(ls, (r) => r.t.nominal))}</td><td class="num">${fmtNum(sum(ls, (r) => pend(r.t)))}</td><td></td><td class="num">${rp(sum(ls, (r) => r.t.laba))}</td></tr></tfoot></table></div></div>`).join('')}`; }).join('') || '<p class="muted">Tidak ada transaksi bank / e-wallet / server pada periode ini.</p>'}
        <p class="small muted">Net profit = admin / harga jual − modal − potongan admin bank & biaya admin server (sudah otomatis dipotong saat transaksi).</p>`;
      return;
    }
    if (F.tab === 'kategori') {
      const rows = KATEGORI.map((k) => { const ls = L.filter((l) => l.kat === k.id); return { nama: k.nama, warna: k.warna, n: ls.length, omzet: sum(ls, (l) => l.omzet), laba: sum(ls, (l) => l.laba) }; }).filter((r) => r.n || !F.kats.length);
      const keys = KATEGORI.filter((k) => !F.kats.length || F.kats.includes(k.id));
      const per = groupBy(L, (l) => periodKey(l.t.waktu, F.group));
      const series = periodList(F.d1, F.d2, F.group).map((k) => { const v = {}; (per[k] || []).forEach((l) => (v[l.kat] = (v[l.kat] || 0) + l.laba)); return { label: periodLabel(k, F.group), short: periodLabel(k, F.group), values: v }; });
      box.innerHTML = aggTable(rows, 'Kategori', laba) + `<h3 style="margin-top:16px">Tren laba per kategori</h3>${App.barChart(series, keys)}`;
      /* rincian per kategori x menu */
      box.innerHTML += `<h3 style="margin-top:16px">Rincian kategori × menu</h3>` + aggTable(agg(L, (l) => l.kat + '|' + l.menu, (k) => { const [kat, m] = k.split('|'); return { nama: `${katNama(kat)} → ${menuById(m).nama}`, warna: katWarna(kat) }; }), 'Kategori → menu', laba);
    } else if (F.tab === 'menu') {
      box.innerHTML = aggTable(agg(L, (l) => l.menu, (k) => ({ nama: menuById(k).nama, ic: menuById(k).ic })), 'Menu', laba);
    } else if (F.tab === 'tren') {
      const per = groupBy(L, (l) => periodKey(l.t.waktu, F.group));
      const keys = KATEGORI.filter((k) => !F.kats.length || F.kats.includes(k.id));
      const ps = periodList(F.d1, F.d2, F.group);
      const series = ps.map((k) => { const v = {}; (per[k] || []).forEach((l) => (v[l.kat] = (v[l.kat] || 0) + l.laba)); return { label: periodLabel(k, F.group), short: periodLabel(k, F.group), values: v }; });
      box.innerHTML = App.barChart(series, keys, { h: 220 }) + `<div class="tbl-wrap" style="margin-top:14px"><table class="t"><thead><tr><th>Periode</th>${keys.map((k) => `<th class="num">${k.nama}</th>`).join('')}<th class="num">Total laba</th><th class="num">Transaksi</th></tr></thead><tbody>
        ${ps.slice().reverse().map((k) => { const ls = per[k] || []; return `<tr><td>${F.group === 'hari' ? fmtTgl(k) : periodLabel(k, F.group)}</td>${keys.map((c) => `<td class="num">${fmtNum(sum(ls.filter((l) => l.kat === c.id), (l) => l.laba))}</td>`).join('')}<td class="num"><b>${rp(sum(ls, (l) => l.laba))}</b></td><td class="num">${new Set(ls.map((l) => l.t)).size}</td></tr>`; }).join('')}
        </tbody></table></div>`;
    } else if (F.tab === 'kasir') {
      box.innerHTML = aggTable(agg(L, (l) => l.t.kasirId, (k) => ({ nama: App.userName(k) })), 'Kasir', laba);
    } else if (F.tab === 'kanal') {
      box.innerHTML = aggTable(agg(L, (l) => l.t.kanalMasuk || 'cash', (k) => ({ nama: 'Masuk ke ' + App.kanalNama(k) })), 'Kanal uang masuk', laba) + '<h3 style="margin-top:16px">Per server pulsa</h3>' + aggTable(agg(L.filter((l) => l.t.serverId), (l) => l.t.serverId, (k) => ({ nama: App.kanalNama(k) })), 'Server', laba);
    } else if (F.tab === 'produk') {
      const pl = [];
      L.forEach((l) => { if (ITEM_MENU.includes(l.t.menu)) (l.t.items || []).filter((i) => i.kat === l.kat).forEach((i) => pl.push({ key: i.nama, kat: l.kat, qty: i.qty, omzet: i.harga * i.qty, laba: (i.harga - i.modal) * i.qty })); else if (l.t.produkNama) pl.push({ key: l.t.produkNama, kat: l.kat, qty: 1, omzet: l.omzet, laba: l.laba }); });
      box.innerHTML = aggTable(agg(pl, (x) => x.key + '|' + x.kat, (k) => ({ nama: `${k.split('|')[0]} · ${katNama(k.split('|')[1])}`, warna: katWarna(k.split('|')[1]) })), 'Produk / barang', laba);
    } else if (F.tab === 'detail') {
      const list = R.trx.slice().sort((a, b) => b.waktu.localeCompare(a.waktu));
      const full = App.can('pelanggan.full');
      box.innerHTML = `<p class="small muted">${list.length} transaksi${list.length > 500 ? ' — menampilkan 500 terbaru, ekspor untuk semua' : ''}</p><div class="tbl-wrap"><table class="t"><thead><tr><th>Waktu</th><th>No</th><th>Outlet</th><th>Menu</th><th>Kategori</th><th>Keterangan</th><th class="num">Nominal</th><th class="num">Admin</th><th class="num">Total</th><th class="num">Laba</th><th>Kasir</th><th></th></tr></thead><tbody>
        ${list.slice(0, 500).map((t) => `<tr><td class="small">${fmtTglJam(t.waktu)}</td><td class="small">${esc(t.no)}</td><td class="small">${esc(App.outletName(t.outletId).replace('MU Komunika ', ''))}</td><td>${menuById(t.menu).ic} ${esc(menuById(t.menu).nama)}</td><td>${[...new Set(App.lines(t).map((l) => katNama(l.kat)))].join(', ')}</td><td class="small">${esc(t.produkNama || (t.items ? t.items.map((i) => i.nama + '×' + i.qty).join(', ') : '') || [t.tujuan?.penyedia, t.tujuan?.nomor ? (full ? t.tujuan.nomor : maskNo(t.tujuan.nomor)) : ''].filter(Boolean).join(' '))}${t.ajuanBatal ? ` <span class="badge bad">Ajuan batal: ${esc(t.ajuanBatal.alasan)}</span>` : ''}</td><td class="num">${fmtNum(t.nominal)}</td><td class="num">${fmtNum(t.admin)}</td><td class="num">${fmtNum(t.total)}</td><td class="num">${fmtNum(t.laba)}</td><td class="small">${esc(App.userName(t.kasirId))}</td><td><div class="row"><button class="btn sm" data-r="${t.id}">Struk</button>${t.ajuanBatal && App.can('trx.edit') ? `<button class="btn sm danger" data-b="${t.id}">Batalkan</button>` : ''}</div></td></tr>`).join('')}
        </tbody></table></div>`;
      $$('[data-r]', box).forEach((b) => (b.onclick = () => App.showReceipt(DB.transaksi.find((t) => t.id === b.dataset.r))));
      $$('[data-b]', box).forEach((b) => (b.onclick = () => App.cancelTrx(DB.transaksi.find((t) => t.id === b.dataset.b))));
    } else if (F.tab === 'pengeluaran') {
      const g = agg(R.peng.map((p) => ({ ...p, omzet: p.nominal, laba: p.nominal, qty: 1 })), (p) => p.kategori, (k) => ({ nama: k }));
      box.innerHTML = `<div class="tbl-wrap"><table class="t"><thead><tr><th>Kategori</th><th class="num">Jumlah</th><th class="num">Total</th></tr></thead><tbody>${g.map((r) => `<tr><td>${esc(r.nama)}${OPEX_EXCL.includes(r.nama) ? ' <span class="badge">bukan opex</span>' : ''}</td><td class="num">${r.n}</td><td class="num">${rp(r.omzet)}</td></tr>`).join('') || '<tr><td colspan="3" class="muted">Tidak ada.</td></tr>'}</tbody></table></div>
        <h3 style="margin-top:14px">Rincian</h3><div class="tbl-wrap"><table class="t"><tbody>${R.peng.slice().reverse().map((p) => `<tr><td class="small">${fmtTglJam(p.waktu)}</td><td>${esc(App.outletName(p.outletId).replace('MU Komunika ', ''))}</td><td>${esc(p.kategori)}</td><td class="small">${esc(p.ket || '')}</td><td>${esc(App.kanalNama(p.kanal))}</td><td class="num">${rp(p.nominal)}</td></tr>`).join('')}</tbody></table></div>`;
    }
  }

  /* =================== RIWAYAT TRANSAKSI =================== */
  const RW = { d1: '', d2: '', q: '', page: 1, menu: '' };
  /* tombol cepat periode Riwayat: hari ini, kemarin, 7 hari, bulan ini */
  const rwRange = (k) => { const t = dstr(); if (k === 'kemarin') { const y = addDays(t, -1); return [y, y]; } return [k === 'hari' ? t : k === '7' ? addDays(t, -6) : t.slice(0, 7) + '-01', t]; };
  const rwChip = () => ['hari', 'kemarin', '7', 'bulan'].find((k) => { const r = rwRange(k); return r[0] === RW.d1 && r[1] === RW.d2; }) || '';
  App.views.riwayat = (el) => {
    if (!RW.d1) RW.d1 = RW.d2 = dstr();
    if (App.cloud && App.cloud.on && App.cloud.loadedFrom && RW.d1 < App.cloud.loadedFrom && App.cloud.ensureRange) {
      el.innerHTML = '<div class="card"><p>⏳ Mengambil data lama dari cloud…</p></div>';
      App.cloud.ensureRange(RW.d1).then(() => App.views.riwayat(el)).catch((e) => (el.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`));
      return;
    }
    const outlet = App.outletId();
    const u = App.user();
    const [a, b] = App.isoRange(RW.d1, RW.d2);
    const q = RW.q.toLowerCase();
    const list = DB.transaksi.filter((t) => App.inScope(t.outletId, outlet) && t.waktu >= a && t.waktu <= b && (u.role !== 'kasir' || t.outletId === u.outletId) && (!RW.menu || t.menu === RW.menu)
      && (!q || [t.no, menuById(t.menu).nama, App.trxKet(t), App.userName(t.kasirId), t.catatan].join(' ').toLowerCase().includes(q))).sort((x, y) => y.waktu.localeCompare(x.waktu));
    const aktif = list.filter((t) => t.status !== 'batal');
    const per = 25, pages = Math.max(1, Math.ceil(list.length / per));
    RW.page = Math.min(RW.page, pages);
    const showLaba = App.can('laporan');
    el.innerHTML = `<div class="page-head"><div class="ph-ic">🕑</div><div><h1>Riwayat Transaksi</h1><span class="muted">${esc(App.outletName(outlet))}</span></div><span class="grow"></span>${showLaba ? `<button class="btn c-wa" id="rw-wa">${App.ic('whatsapp', 15)} Kirim WA (gambar)</button>` : ''}<button class="btn primary" id="rw-pdf">📄 Lihat Rekap PDF</button><button class="btn" id="rw-csv">⬇️ Excel</button></div>
      <div class="card"><div class="row" style="flex-wrap:wrap">
        <input id="rw-q" placeholder="Cari invoice / barang / pelanggan…" value="${esc(RW.q)}" style="flex:1;min-width:200px">
        <select id="rw-m"><option value="">Semua menu</option>${MENU.map((m) => `<option value="${m.id}" ${RW.menu === m.id ? 'selected' : ''}>${m.ic} ${esc(m.nama)}</option>`).join('')}</select>
        <input type="date" id="rw-d1" value="${RW.d1}"><span>s/d</span><input type="date" id="rw-d2" value="${RW.d2}">
        <div class="chips">${[['hari', 'Hari ini'], ['kemarin', 'Kemarin'], ['7', '7 hari'], ['bulan', 'Bulan ini']].map(([k, n]) => `<span class="chip${rwChip() === k ? ' on' : ''}" data-rp="${k}">${n}</span>`).join('')}</div></div>
        <div class="row small" style="margin:10px 0"><span><b>${aktif.length}</b> transaksi</span><span>Nilai <b>${rp(sum(aktif, (t) => t.total))}</b></span>${showLaba ? `<span>Laba <b>${rp(sum(aktif, (t) => sum(App.lines(t), (l) => l.laba)))}</b></span>` : ''}${list.length - aktif.length ? `<span class="muted">${list.length - aktif.length} dibatalkan</span>` : ''}</div>
        ${list.length ? App.trxTable(list.slice((RW.page - 1) * per, RW.page * per), { outletCol: outlet === 'all' }) : '<p class="muted">Tidak ada transaksi.</p>'}
        <div class="row" style="margin-top:10px"><span class="small muted">Hal ${RW.page} dari ${pages} (total ${list.length})</span><span class="grow"></span><button class="btn sm" id="rw-prev" ${RW.page <= 1 ? 'disabled' : ''}>‹ Prev</button><button class="btn sm" id="rw-next" ${RW.page >= pages ? 'disabled' : ''}>Next ›</button></div></div>`;
    App.bindTrxTable(el);
    const re = () => App.views.riwayat(el);
    if ($('#rw-wa', el)) $('#rw-wa', el).onclick = () => App.kirimResmi(outlet, RW.d1, RW.d2);
    $('#rw-q', el).oninput = (e) => { RW.q = e.target.value; RW.page = 1; const p = e.target.selectionStart; re(); const i = $('#rw-q', el); i.focus(); i.setSelectionRange(p, p); };
    $('#rw-m', el).onchange = (e) => { RW.menu = e.target.value; RW.page = 1; re(); };
    $('#rw-d1', el).onchange = (e) => { RW.d1 = e.target.value; if (RW.d2 < RW.d1) RW.d2 = RW.d1; RW.page = 1; re(); };
    $('#rw-d2', el).onchange = (e) => { RW.d2 = e.target.value; RW.page = 1; re(); };
    $$('[data-rp]', el).forEach((c) => (c.onclick = () => { const r = rwRange(c.dataset.rp); RW.d1 = r[0]; RW.d2 = r[1]; RW.page = 1; re(); }));
    $('#rw-prev', el).onclick = () => { RW.page--; re(); };
    $('#rw-next', el).onclick = () => { RW.page++; re(); };
    $('#rw-csv', el).onclick = () => App.csv(`riwayat-${RW.d1}_${RW.d2}.csv`, [['Waktu', 'No', 'Outlet', 'Menu', 'Keterangan', 'Bayar admin', 'Nominal', 'Admin', 'Total', ...(showLaba ? ['Modal', 'Laba'] : []), 'Kasir', 'Status'], ...list.map((t) => [fmtTglJam(t.waktu), t.no, App.outletName(t.outletId), menuById(t.menu).nama, App.trxKet(t), App.viaNama(t), t.nominal, t.admin, t.total, ...(showLaba ? [t.modal, t.laba] : []), App.userName(t.kasirId), t.status])]);
    /* rekap PDF: format Laporan Dokumen Resmi, file Rekap_Transaksi_YYYY-MM-DD.pdf, mengikuti filter yang dipilih */
    $('#rw-pdf', el).onclick = () => App.unduhRekapPDF(list, outlet, RW.d1, RW.d2, [RW.menu ? menuById(RW.menu).nama : '', RW.q ? `cari "${RW.q}"` : ''].filter(Boolean).join(' · ') || 'Semua transaksi');
  };

  function exportCSV(R) {
    const rows = [['Laporan', App.outletName(F.outlet), F.d1, F.d2], [], ['Kategori', 'Transaksi', 'Nilai transaksi', 'Laba']];
    KATEGORI.forEach((k) => { const ls = R.lines.filter((l) => l.kat === k.id); if (ls.length) rows.push([k.nama, ls.length, sum(ls, (l) => l.omzet), sum(ls, (l) => l.laba)]); });
    rows.push([], ['Waktu', 'No', 'Outlet', 'Menu', 'Kategori', 'Produk/Tujuan', 'Nominal', 'Admin', 'Modal', 'Total', 'Laba', 'Kanal masuk', 'Kanal keluar/server', 'Kasir']);
    R.trx.slice().sort((a, b) => a.waktu.localeCompare(b.waktu)).forEach((t) => rows.push([fmtTglJam(t.waktu), t.no, App.outletName(t.outletId), menuById(t.menu).nama, [...new Set(App.lines(t).map((l) => katNama(l.kat)))].join('+'), t.produkNama || (t.items ? t.items.map((i) => i.nama + 'x' + i.qty).join(', ') : [t.tujuan?.penyedia, t.tujuan?.atasNama].filter(Boolean).join(' ')), t.nominal, t.admin, t.modal, t.total, t.laba, App.kanalNama(t.kanalMasuk), App.kanalNama(t.kanalKeluar || t.serverId || ''), App.userName(t.kasirId)]));
    App.csv(`laporan-${F.outlet}-${F.d1}_${F.d2}.csv`, rows);
  }
})();
