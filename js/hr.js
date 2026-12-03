/* Absensi & Penggajian */
'use strict';
(() => {
  const ST = { hadir: ['Hadir', 'good'], telat: ['Telat', 'warn'], izin: ['Izin', ''], sakit: ['Sakit', ''], alfa: ['Alfa', 'bad'], libur: ['Libur', ''] };
  const stBadge = (s, pending) => `<span class="badge ${(ST[s] || ['', ''])[1]}">${(ST[s] || [s])[0]}${pending ? ' (menunggu)' : ''}</span>`;
  const karyawan = () => DB.users.filter((u) => u.role !== 'owner' && u.aktif && App.inOutlet(u.outletId));

  /* =================== ABSENSI =================== */
  App.views.absensi = (el) => {
    const u = App.user();
    const today = dstr();
    let h = '';
    if (u.role !== 'owner') {
      const rec = DB.absensi.find((a) => a.userId === u.id && a.tanggal === today);
      const tm = (x) => (x ? tstr(new Date(x)) : '--:--');
      h += `<div class="grid g2"><div class="card"><h2>Absen hari ini · ${HARI[new Date().getDay()]}, ${fmtTgl(new Date().toISOString())}</h2>
        <label class="f">Outlet<select id="abs-o" ${rec ? 'disabled' : ''}>${App.outletsOf('all').map((o) => `<option value="${o.id}" ${(rec ? rec.outletId : u.outletId) === o.id ? 'selected' : ''}>${esc(o.nama)}</option>`).join('')}</select></label>
        <div class="abs-times"><div><span class="sv-lbl">Masuk</span><b>${tm(rec && rec.masuk)}</b></div><div><span class="sv-lbl">Pulang</span><b>${tm(rec && rec.pulang)}</b></div></div>
        <div class="abs-box" style="margin-top:14px"><button class="btn primary abs-btn" id="b-masuk" ${rec ? 'disabled' : ''}>${App.ic('clock', 18)} Masuk</button><button class="btn abs-btn" id="b-pulang" ${!rec || !rec.masuk || rec.pulang ? 'disabled' : ''}>${App.ic('logout', 18)} Pulang</button></div></div>
        <div class="card"><h3>Riwayat saya bulan ini</h3>${riwayat(u.id)}</div></div>`;
    }
    if (App.can('absensi.kelola') || u.role === 'owner') {
      const ks = karyawan();
      const recs = DB.absensi.filter((a) => a.tanggal === today);
      const pend = DB.absensi.filter((a) => a.pending && ks.some((k) => k.id === a.userId));
      h += `${pend.length ? `<div class="card"><h3>Pengajuan izin menunggu persetujuan</h3><table class="t"><tbody>${pend.map((a) => `<tr><td>${esc(App.userName(a.userId))}</td><td>${fmtTgl(a.tanggal)}</td><td>${stBadge(a.status)}</td><td>${esc(a.ket || '')}</td><td><button class="btn sm primary" data-ok="${a.id}">Setujui</button> <button class="btn sm danger" data-no="${a.id}">Tolak</button></td></tr>`).join('')}</tbody></table></div>` : ''}
        <div class="card"><div class="card-head"><h2>Kehadiran hari ini</h2>${u.role === 'owner' ? '<button class="btn" id="abs-manual">+ Input manual</button>' : ''}</div>
        <div class="tbl-wrap"><table class="t"><thead><tr><th>Karyawan</th><th>Outlet</th><th>Masuk</th><th>Pulang</th></tr></thead><tbody>
        ${ks.map((k) => { const r = recs.find((a) => a.userId === k.id); return `<tr><td>${esc(k.nama)}<div class="small muted">${esc(k.jabatan)}</div></td><td>${esc(App.outletName(r ? r.outletId : k.outletId).replace('MU Komunika ', ''))}</td><td>${r && r.masuk ? `<b>${tstr(new Date(r.masuk))}</b>` : r ? stBadge(r.status, r.pending) : '<span class="badge bad">Belum absen</span>'}</td><td>${r && r.pulang ? `<b>${tstr(new Date(r.pulang))}</b>` : '-'}</td></tr>`; }).join('')}
        </tbody></table></div></div>
        <div class="card"><div class="card-head"><h2>Rekap bulanan</h2><input type="month" id="rk-bln" value="${today.slice(0, 7)}"></div><div id="rekap"></div></div>`;
    }
    el.innerHTML = h;
    bindAbsen(el, u);
    if ($('#rekap', el)) { const draw = () => rekapBulanan($('#rekap', el), $('#rk-bln', el).value); $('#rk-bln', el).onchange = draw; draw(); }
    $$('[data-ok]', el).forEach((b) => (b.onclick = () => { const a = DB.absensi.find((x) => x.id === b.dataset.ok); a.pending = false; App.log('setujui izin', App.userName(a.userId) + ' ' + a.tanggal); App.save(); App.render(); }));
    $$('[data-no]', el).forEach((b) => (b.onclick = () => { const a = DB.absensi.find((x) => x.id === b.dataset.no); a.status = 'alfa'; a.pending = false; App.log('tolak izin', App.userName(a.userId) + ' ' + a.tanggal); App.save(); App.render(); }));
    const man = $('#abs-manual', el);
    if (man) man.onclick = () => manualAbsen();
  };

  function riwayat(userId) {
    const m = dstr().slice(0, 7);
    const list = DB.absensi.filter((a) => a.userId === userId && a.tanggal.startsWith(m)).sort((a, b) => b.tanggal.localeCompare(a.tanggal));
    return list.length ? `<div class="tbl-wrap" style="max-height:260px"><table class="t"><tbody>${list.map((a) => `<tr><td>${fmtTgl(a.tanggal)}</td><td>${stBadge(a.status, a.pending)}</td><td>${a.masuk ? tstr(new Date(a.masuk)) : ''}${a.pulang ? ' – ' + tstr(new Date(a.pulang)) : ''}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Belum ada.</p>';
  }

  /* absen sederhana: pilih outlet, tekan Masuk / Pulang */
  function bindAbsen(el, u) {
    const bm = $('#b-masuk', el), bp = $('#b-pulang', el);
    if (bm) bm.onclick = () => {
      const today = dstr();
      if (DB.absensi.some((a) => a.userId === u.id && a.tanggal === today)) return toast('Hari ini sudah absen masuk', 'bad');
      const o = DB.outlets.find((x) => x.id === $('#abs-o', el).value) || DB.outlets[0];
      const now = new Date();
      const [hh, mm] = (o.jamMasuk || '08:00').split(':').map(Number);
      const batas = new Date(); batas.setHours(hh, mm + (o.toleransi || 0), 0, 0);
      DB.absensi.push({ id: uid(), userId: u.id, outletId: o.id, tanggal: today, masuk: now.toISOString(), status: now > batas ? 'telat' : 'hadir' });
      App.log('absen masuk', `${u.nama} ${tstr(now)} · ${App.outletName(o.id)}`);
      App.save(); toast('Absen masuk tercatat ' + tstr(now), 'good'); App.render();
    };
    if (bp) bp.onclick = () => {
      const rec = DB.absensi.find((a) => a.userId === u.id && a.tanggal === dstr());
      if (!rec) return;
      const now = new Date();
      rec.pulang = now.toISOString();
      App.log('absen pulang', `${u.nama} ${tstr(now)}`);
      App.save(); toast('Absen pulang tercatat ' + tstr(now), 'good'); App.render();
    };
  }

  function rekapBulanan(box, ym) {
    const ks = karyawan();
    const [y, m] = ym.split('-').map(Number);
    const days = new Date(y, m, 0).getDate();
    const sym = { hadir: '✓', telat: 'T', izin: 'I', sakit: 'S', alfa: 'A', libur: 'L' };
    const col = { hadir: 'var(--good)', telat: 'var(--warn)', alfa: 'var(--bad)' };
    box.innerHTML = `<div class="tbl-wrap"><table class="t" style="font-size:12px"><thead><tr><th>Karyawan</th>${Array.from({ length: days }, (_, i) => `<th style="padding:6px 3px;text-align:center">${i + 1}</th>`).join('')}<th class="num">Hadir</th><th class="num">Telat</th><th class="num">Izin/Sakit</th><th class="num">Alfa</th></tr></thead><tbody>
      ${ks.map((k) => { const recs = DB.absensi.filter((a) => a.userId === k.id && a.tanggal.startsWith(ym)); const c = (s) => recs.filter((a) => a.status === s && !a.pending).length; return `<tr><td style="white-space:nowrap">${esc(k.nama)}</td>${Array.from({ length: days }, (_, i) => { const r = recs.find((a) => a.tanggal === `${ym}-${pad(i + 1)}`); return `<td style="padding:6px 3px;text-align:center;font-weight:700;color:${r ? col[r.status] || 'inherit' : 'var(--border)'}">${r ? sym[r.status] : '·'}</td>`; }).join('')}<td class="num">${c('hadir') + c('telat')}</td><td class="num">${c('telat')}</td><td class="num">${c('izin') + c('sakit')}</td><td class="num">${c('alfa')}</td></tr>`; }).join('')}
      </tbody></table></div><p class="small muted">✓ hadir · T telat · I izin · S sakit · A alfa · L libur</p>`;
  }

  function manualAbsen() {
    App.modal('Input / koreksi absensi', `<div class="grid g2">
      <label class="f">Karyawan<select id="ma-u">${karyawan().map((k) => `<option value="${k.id}">${esc(k.nama)}</option>`).join('')}</select></label>
      <label class="f">Tanggal<input type="date" id="ma-t" value="${dstr()}"></label>
      <label class="f">Status<select id="ma-s">${Object.keys(ST).map((s) => `<option value="${s}">${ST[s][0]}</option>`).join('')}</select></label>
      <label class="f">Jam masuk<input type="time" id="ma-in" value="08:00"></label>
      <label class="f" style="grid-column:1/-1">Keterangan<input id="ma-k"></label></div>`, {
      foot: '<button class="btn primary" id="ma-save">Simpan</button>',
      onMount: (m, close) => {
        $('#ma-save', m).onclick = () => {
          const userId = $('#ma-u', m).value, tanggal = $('#ma-t', m).value, status = $('#ma-s', m).value;
          const u = DB.users.find((x) => x.id === userId);
          DB.absensi = DB.absensi.filter((a) => !(a.userId === userId && a.tanggal === tanggal));
          DB.absensi.push({ id: uid(), userId, outletId: u.outletId, tanggal, status, masuk: ['hadir', 'telat'].includes(status) ? new Date(`${tanggal}T${$('#ma-in', m).value}:00`).toISOString() : undefined, ket: $('#ma-k', m).value, manual: App.user().id });
          App.log('absen manual', `${u.nama} ${tanggal} ${status}`); App.save(); close(); App.render();
        };
      },
    });
  }

  /* =================== PENGGAJIAN =================== */
  App.hitungGaji = (u, ym, sampai) => {
    const [y, m] = ym.split('-').map(Number);
    const days = new Date(y, m, 0).getDate();
    const last = sampai && sampai.startsWith(ym) ? +sampai.slice(8, 10) : days;
    const harian = [];
    let akum = 0;
    /* bagi hasil service: 50% laba kotor service per hari untuk teknisinya */
    const svByDay = {};
    DB.transaksi.forEach((t) => { if (t.menu === "service" && t.status !== "batal" && t.bagiTeknisi && (t.service || {}).teknisi === u.id) { const d = dstr(new Date(t.waktu)); if (d.startsWith(ym)) (svByDay[d] = svByDay[d] || []).push(t); } });
    for (let d = 1; d <= last; d++) {
      const tgl = `${ym}-${pad(d)}`;
      const r = DB.absensi.find((a) => a.userId === u.id && a.tanggal === tgl && !a.pending);
      const masuk = r && ['hadir', 'telat'].includes(r.status);
      const g = masuk ? u.gajiHarian : 0, mk = masuk ? u.makanHarian : 0;
      const sv = sum(svByDay[tgl] || [], (t) => t.bagiTeknisi), svN = (svByDay[tgl] || []).length;
      akum += g + mk + sv;
      harian.push({ tgl, status: r ? r.status : null, gaji: g, makan: mk, sv, svN, sub: g + mk + sv, akum });
    }
    const inM = (s) => s && s.startsWith(ym);
    const bonus = DB.bonus.filter((b) => b.userId === u.id && inM(b.tanggal));
    const kasbon = DB.kasbon.filter((b) => b.userId === u.id && inM(b.tanggal));
    const kurang = DB.shifts.filter((s) => s.kasirId === u.id && s.status === 'closed' && s.approval === 'kekurangan' && s.selisih < 0 && inM(dstr(new Date(s.buka))));
    const hadir = harian.filter((h) => h.gaji || h.makan).length;
    const totSv = sum(harian, (h) => h.sv), svUnit = sum(harian, (h) => h.svN);
    const totGaji = sum(harian, (h) => h.gaji), totMakan = sum(harian, (h) => h.makan);
    const totBonus = sum(bonus, (b) => b.nominal), totKasbon = sum(kasbon, (b) => b.nominal), totKurang = -sum(kurang, (s) => s.selisih);
    const total = totGaji + totMakan + totSv + totBonus - totKasbon - totKurang;
    const bayar = DB.gajiBayar.find((g) => g.userId === u.id && g.periode === ym);
    return { u, ym, harian, hadir, totGaji, totMakan, totSv, svUnit, totBonus, totKasbon, totKurang, total, bonus, kasbon, kurang, bayar, hariIni: (harian.find((h) => h.tgl === dstr()) || {}).sub || 0 };
  };

  let gajiYm = dstr().slice(0, 7);
  App.views.gaji = (el) => {
    const u = App.user();
    const d1 = gajiYm + '-01';
    if (App.cloud && App.cloud.on && App.cloud.loadedFrom && d1 < App.cloud.loadedFrom) {
      el.innerHTML = '<div class="card"><p>⏳ Mengambil data periode lama dari cloud…</p></div>';
      App.cloud.ensureRange(d1).then(() => App.views.gaji(el)).catch((e) => (el.innerHTML = `<div class="alert bad">${esc(e.message)}</div>`));
      return;
    }
    const own = !App.can('gaji.lihat') && !App.can('*');
    const list = own ? [u] : karyawan();
    const sampai = gajiYm === dstr().slice(0, 7) ? dstr() : null;
    const G = list.map((k) => App.hitungGaji(k, gajiYm, sampai));
    const isOwner = u.role === 'owner';
    el.innerHTML = `<div class="card-head"><h1>Penggajian</h1><div class="row"><input type="month" id="g-ym" value="${gajiYm}">${isOwner ? '<button class="btn" id="g-bonus">+ Bonus</button><button class="btn" id="g-kasbon">+ Kasbon</button>' : ''}</div></div>
      <div class="alert">💡 Gaji dihitung <b>harian</b>: setiap hari hadir = gaji harian + uang makan, ditambah <b>bagi hasil service</b> untuk teknisi (50% laba kotor service yang dikerjakannya hari itu), lalu <b>dibayar bulanan</b>. ${sampai ? 'Bulan berjalan dihitung sampai hari ini.' : ''}</div>
      <div class="grid g4" style="margin-bottom:16px">
        <div class="stat hl"><div class="lbl">Total gaji ${BULAN[+gajiYm.slice(5) - 1]}</div><div class="val">${rp(sum(G, (g) => g.total))}</div><div class="sub">${G.length} karyawan</div></div>
        <div class="stat"><div class="lbl">Gaji hari ini</div><div class="val">${rp(sum(G, (g) => g.hariIni))}</div></div>
        <div class="stat"><div class="lbl">Bagi hasil service</div><div class="val">${rp(sum(G, (g) => g.totSv))}</div><div class="sub">${sum(G, (g) => g.svUnit)} unit servis · 50% laba kotor</div></div>
        <div class="stat"><div class="lbl">Potongan (kasbon + kas)</div><div class="val">${rp(sum(G, (g) => g.totKasbon + g.totKurang))}</div></div></div>
      <div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Karyawan</th><th class="num">Hadir</th><th class="num">Gaji harian</th><th class="num">Uang makan</th><th class="num">Bagi hasil service</th><th class="num">Bonus</th><th class="num">Kasbon</th><th class="num">Kurang kas</th><th class="num">Total</th><th>Status</th><th></th></tr></thead><tbody>
      ${G.map((g) => `<tr><td><b>${esc(g.u.nama)}</b><div class="small muted">${esc(g.u.jabatan)} · ${esc(App.outletName(g.u.outletId).replace('MU Komunika ', ''))} · ${rp(g.u.gajiHarian)}+${rp(g.u.makanHarian)}/hari${g.u.hp ? '' : ' · <span style="color:var(--warn)">no. WA belum diisi</span>'}</div></td><td class="num">${g.hadir}</td><td class="num">${rp(g.totGaji)}</td><td class="num">${rp(g.totMakan)}</td><td class="num">${g.totSv ? rp(g.totSv) + `<div class="small muted">${g.svUnit} unit</div>` : '-'}</td><td class="num">${rp(g.totBonus)}</td><td class="num">${g.totKasbon ? '-' + rp(g.totKasbon) : '-'}</td><td class="num">${g.totKurang ? '-' + rp(g.totKurang) : '-'}</td><td class="num"><b>${rp(g.total)}</b></td><td>${g.bayar ? `<span class="badge good">Dibayar ${fmtTgl(g.bayar.waktu)}</span>` : '<span class="badge warn">Belum dibayar</span>'}</td><td><div class="row" style="flex-wrap:nowrap"><button class="btn sm" data-d="${g.u.id}">Rincian</button><button class="btn sm" data-slip="${g.u.id}">Slip</button>${isOwner && !g.bayar ? `<button class="btn sm primary" data-b="${g.u.id}">Bayar</button>` : ''}</div></td></tr>`).join('')}
      </tbody><tfoot><tr><td>Total</td><td class="num">${sum(G, (g) => g.hadir)}</td><td class="num">${rp(sum(G, (g) => g.totGaji))}</td><td class="num">${rp(sum(G, (g) => g.totMakan))}</td><td class="num">${rp(sum(G, (g) => g.totSv))}</td><td class="num">${rp(sum(G, (g) => g.totBonus))}</td><td class="num">${rp(sum(G, (g) => g.totKasbon))}</td><td class="num">${rp(sum(G, (g) => g.totKurang))}</td><td class="num">${rp(sum(G, (g) => g.total))}</td><td colspan="2"></td></tr></tfoot></table></div></div>`;
    $('#g-ym', el).onchange = (e) => { gajiYm = e.target.value; App.views.gaji(el); };
    $$('[data-d]', el).forEach((b) => (b.onclick = () => detail(G.find((g) => g.u.id === b.dataset.d))));
    $$('[data-slip]', el).forEach((b) => (b.onclick = () => kirimSlip(G.find((g) => g.u.id === b.dataset.slip))));
    $$('[data-b]', el).forEach((b) => (b.onclick = () => bayar(G.find((g) => g.u.id === b.dataset.b), el)));
    if (isOwner) { $('#g-bonus', el).onclick = () => formAdj('bonus', el); $('#g-kasbon', el).onclick = () => formAdj('kasbon', el); }
  };

  /* ---------- slip gaji (gambar, gaya dokumen) ---------- */
  App.slipGajiHTML = (g, logo) => {
    const T = App.tokoInfo(g.u.outletId);
    const per = `${BULAN[+g.ym.slice(5) - 1]} ${g.ym.slice(0, 4)}`;
    const R = (k, v, neg) => `<tr><td style="padding:7px 10px;border-bottom:1px solid #eee">${k}</td><td style="padding:7px 10px;border-bottom:1px solid #eee;text-align:right;font-family:'JetBrains Mono',Consolas,monospace;${neg ? 'color:#C8102E' : ''}">${neg ? '-' : ''}${rp(v)}</td></tr>`;
    const pend = [R(`Gaji harian <span style="color:#888">(${g.hadir} hari × ${rp(g.u.gajiHarian)})</span>`, g.totGaji), R(`Uang makan <span style="color:#888">(${g.hadir} hari × ${rp(g.u.makanHarian)})</span>`, g.totMakan)];
    if (g.totSv) pend.push(R(`Bagi hasil service 50% <span style="color:#888">(${g.svUnit} unit)</span>`, g.totSv));
    g.bonus.forEach((b) => pend.push(R(`Bonus ${esc(b.ket || '')} <span style="color:#888">${fmtTgl(b.tanggal)}</span>`, b.nominal)));
    const pot = [...g.kasbon.map((b) => R(`Kasbon ${esc(b.ket || '')} <span style="color:#888">${fmtTgl(b.tanggal)}</span>`, b.nominal, 1)), ...g.kurang.map((s) => R(`Kekurangan kas <span style="color:#888">${fmtTgl(s.buka)}</span>`, -s.selisih, 1))];
    const head = (t, c) => `<div style="background:${c};color:#fff;font-weight:800;font-size:11px;letter-spacing:.12em;padding:7px 10px;border-radius:6px 6px 0 0;margin-top:14px">${t}</div>`;
    const svRows = g.harian.filter((h) => h.sv);
    return `<div style="width:620px;box-sizing:border-box;padding:28px 30px;background:#fff;color:#1a1a1a;font-family:'Plus Jakarta Sans','Segoe UI',sans-serif;font-size:13px">
      <div style="display:flex;align-items:center;gap:14px;border-bottom:3px solid #1a1a1a;padding-bottom:14px"><img src="${logo}" alt="" style="width:58px;height:58px;border-radius:12px;object-fit:cover"><div style="flex:1"><div style="font-weight:900;font-size:18px">${esc(T.nama.toUpperCase())}</div><div style="font-size:11px;color:#666">${esc(T.alamat || '')}${T.hp ? ' · WA ' + esc(T.hp) : ''}</div></div>
        <div style="text-align:right"><div style="font-weight:900;font-size:20px;letter-spacing:.06em">SLIP GAJI</div><div style="font-size:11px;color:#666">Periode ${per}</div></div></div>
      <table style="width:100%;margin-top:14px;font-size:12.5px"><tr><td style="color:#777;width:110px">Nama</td><td><b>${esc(g.u.nama)}</b></td><td style="color:#777;width:110px">Jabatan</td><td><b>${esc(g.u.jabatan || '-')}</b></td></tr>
        <tr><td style="color:#777">Outlet</td><td>${esc(App.outletName(g.u.outletId))}</td><td style="color:#777">Hari hadir</td><td>${g.hadir} hari</td></tr></table>
      ${head('PENDAPATAN', '#1E8A4C')}<table style="width:100%;border-collapse:collapse;background:#F7FBF8">${pend.join('')}</table>
      ${pot.length ? head('POTONGAN', '#C8102E') + `<table style="width:100%;border-collapse:collapse;background:#FDF6F6">${pot.join('')}</table>` : ''}
      ${svRows.length ? `<div style="margin-top:12px;font-size:11px;color:#555"><b>Rincian bagi hasil service:</b> ${svRows.map((h) => `${fmtTgl(h.tgl).replace(/ \d{4}$/, '')}: ${rp(h.sv)}`).join(' · ')}</div>` : ''}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;background:#1a1a1a;color:#fff;border-radius:10px;padding:14px 18px"><span style="font-weight:800;letter-spacing:.1em;font-size:12px">TOTAL DITERIMA</span><span style="font-weight:900;font-size:22px;font-family:'JetBrains Mono',Consolas,monospace">${rp(g.total)}</span></div>
      <div style="margin-top:10px;font-size:11.5px;color:#555">${g.bayar ? `Status: <b style="color:#1E8A4C">DIBAYAR</b> ${fmtTglJam(g.bayar.waktu)}${g.bayar.kanal ? ' via ' + esc(App.kanalNama(g.bayar.kanal)) : ''}` : 'Status: <b style="color:#C27A00">BELUM DIBAYAR</b>'}</div>
      <div style="display:flex;justify-content:space-between;margin-top:26px;font-size:11.5px;text-align:center"><div style="width:40%">Diserahkan oleh<div style="height:46px"></div><div style="border-top:1px solid #1a1a1a;padding-top:3px">Owner</div></div><div style="width:40%">Diterima oleh<div style="height:46px"></div><div style="border-top:1px solid #1a1a1a;padding-top:3px">${esc(g.u.nama)}</div></div></div>
      <div style="margin-top:18px;font-size:10px;color:#999;text-align:center">Dokumen dibuat ${fmtTglJam(new Date().toISOString())} · ${esc(T.nama)}</div></div>`;
  };
  async function kirimSlip(g) {
    const logo = await App.logoDataURL(g.u.outletId);
    const per = `${BULAN[+g.ym.slice(5) - 1]} ${g.ym.slice(0, 4)}`;
    App.kirimLaporan('Slip gaji · ' + g.u.nama, () => App.slipGajiHTML(g, logo), `slip-gaji-${g.u.nama.replace(/\W+/g, '-').toLowerCase()}-${g.ym}.png`,
      `Halo ${g.u.nama}, berikut slip gaji periode ${per}. Total diterima ${rp(g.total)}. Terima kasih atas kerja kerasnya 🙏`, g.u.hp || '');
  }

  function detail(g) {
    App.modal(`Rincian harian · ${g.u.nama}`, `<div class="tbl-wrap"><table class="t"><thead><tr><th>Tanggal</th><th>Status</th><th class="num">Gaji</th><th class="num">Makan</th><th class="num">Bagi hasil service</th><th class="num">Subtotal</th><th class="num">Akumulasi</th></tr></thead><tbody>
      ${g.harian.map((h) => `<tr><td>${HARI[new Date(h.tgl + 'T12:00').getDay()].slice(0, 3)}, ${fmtTgl(h.tgl)}</td><td>${h.status ? stBadge(h.status) : '<span class="muted">-</span>'}</td><td class="num">${rp(h.gaji)}</td><td class="num">${rp(h.makan)}</td><td class="num">${h.sv ? rp(h.sv) + ` <span class="small muted">(${h.svN})</span>` : '-'}</td><td class="num">${rp(h.sub)}</td><td class="num">${rp(h.akum)}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="summary-box" style="margin-top:12px"><div class="ln"><span>Gaji + makan</span><span>${rp(g.totGaji + g.totMakan)}</span></div><div class="ln"><span>Bagi hasil service (50%)</span><span>${rp(g.totSv)}</span></div><div class="ln"><span>Bonus</span><span>${rp(g.totBonus)}</span></div><div class="ln"><span>Kasbon</span><span>-${rp(g.totKasbon)}</span></div><div class="ln"><span>Kekurangan kas</span><span>-${rp(g.totKurang)}</span></div><div class="ln tot"><span>Total</span><span>${rp(g.total)}</span></div></div>`, {
      wide: true,
      foot: `<button class="btn" id="slip-p">${App.ic('printer', 15)} Cetak slip</button><button class="btn c-wa" id="slip-w">${App.ic('whatsapp', 15)} Slip ke WA</button>`,
      onMount: (m) => {
        $('#slip-p', m).onclick = () => App.printHTML(App.slipGajiHTML(g, App.logoOf(g.u.outletId)), '210mm', `slip-gaji-${g.ym}.html`);
        $('#slip-w', m).onclick = () => kirimSlip(g);
      },
    });
  }

  function bayar(g, el) {
    App.modal('Bayar gaji ' + g.u.nama, `<p>Total dibayar: <b style="font-size:20px">${rp(g.total)}</b> untuk ${BULAN[+g.ym.slice(5) - 1]} ${g.ym.slice(0, 4)}.</p>
      <label class="f">Dibayar dari kas outlet<select id="by-o">${App.outletsOf('all').map((o) => `<option value="${o.id}" ${o.id === g.u.outletId ? 'selected' : ''}>${esc(o.nama)}</option>`).join('')}</select></label>
      <label class="f" style="margin-top:8px">Melalui<select id="by-k">${App.kanalAktif().filter((k) => k.tipe !== 'server').map((k) => `<option value="${k.id}">${esc(k.nama)}</option>`).join('')}</select></label>
      <label class="f" style="margin-top:8px">No. WhatsApp karyawan (untuk slip gaji)<input id="by-wa" inputmode="tel" placeholder="08xxxxxxxxxx" value="${esc(g.u.hp || '')}"></label>
      <label class="row small" style="margin-top:8px"><input type="checkbox" id="by-p" checked> Catat sebagai pengeluaran kas</label>
      <label class="row small" style="margin-top:4px"><input type="checkbox" id="by-s2" checked> Setelah dibayar, kirim slip gaji ke WhatsApp karyawan</label>`, {
      foot: '<button class="btn primary" id="by-s">Bayar</button>',
      onMount: (m, close) => {
        $('#by-s', m).onclick = () => {
          const w = new Date().toISOString();
          const wa = $('#by-wa', m).value.trim();
          if (wa && wa !== (g.u.hp || '')) g.u.hp = wa;
          g.bayar = { id: uid(), userId: g.u.id, periode: g.ym, total: g.total, waktu: w, oleh: App.user().id, kanal: $('#by-k', m).value };
          DB.gajiBayar.push(g.bayar);
          if ($('#by-p', m).checked) DB.pengeluaran.push({ id: uid(), outletId: $('#by-o', m).value, kasirId: App.user().id, waktu: w, kategori: 'Gaji karyawan', nominal: g.total, kanal: $('#by-k', m).value, ket: `${g.u.nama} ${g.ym}` });
          App.log('bayar gaji', `${g.u.nama} ${g.ym} ${rp(g.total)}`); App.save(); close(); App.views.gaji(el);
          if ($('#by-s2', m).checked) kirimSlip(g);
        };
      },
    });
  }

  function formAdj(type, el) {
    App.modal(type === 'bonus' ? 'Tambah bonus' : 'Tambah kasbon', `<div class="grid g2">
      <label class="f">Karyawan<select id="aj-u">${karyawan().map((k) => `<option value="${k.id}">${esc(k.nama)}</option>`).join('')}</select></label>
      <label class="f">Tanggal<input type="date" id="aj-t" value="${dstr()}"></label>
      <label class="f">Nominal<input id="aj-n" data-money></label><label class="f">Keterangan<input id="aj-k"></label></div>`, {
      foot: '<button class="btn primary" id="aj-s">Simpan</button>',
      onMount: (m, close) => {
        App.moneyInputs(m);
        $('#aj-s', m).onclick = () => {
          const nominal = num($('#aj-n', m).value); if (!nominal) return toast('Isi nominal', 'bad');
          DB[type].push({ id: uid(), userId: $('#aj-u', m).value, tanggal: $('#aj-t', m).value, nominal, ket: $('#aj-k', m).value });
          App.log(type, `${App.userName($('#aj-u', m).value)} ${rp(nominal)}`); App.save(); close(); App.views.gaji(el);
        };
      },
    });
  }
})();
