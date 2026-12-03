/* Service Center: tiket servis (antrian → selesai → diambil), DP, tiket cetak / WA.
   Laba kotor service dibagi dua: 50% teknisi (masuk penggajian), 50% net profit toko. */
'use strict';
(() => {
  const ST = { antrian: ['Antrian', 'warn'], proses: ['Dikerjakan', ''], selesai: ['Siap diambil', 'good'], diambil: ['Diambil', 'good'], batal: ['Batal', 'bad'] };
  const badge = (s) => `<span class="badge sv-st ${(ST[s] || ['', ''])[1]}">${(ST[s] || [s])[0]}</span>`;
  const curOutlet = () => { const o = App.outletId(); return o === 'all' ? null : o; };
  const kanalBayar = () => App.kanalAktif().filter((k) => k.tipe !== 'server');
  /* teknisi penanggung jawab: hanya akun dengan jabatan Service (outlet ini dulu, lalu outlet lain di pembukuan yang sama) */
  const teknisiList = (outlet) => {
    const s = DB.users.filter((u) => u.aktif !== false && u.jabatan === 'Service' && App.usahaOf(u.outletId) === App.usahaOf(outlet));
    const lokal = s.filter((u) => u.outletId === outlet);
    return lokal.length ? lokal : s;
  };
  /* yang boleh meng-update progres servis: owner, admin, dan akun berjabatan Service */
  const bisaUpdate = () => { const u = App.user(); return u.role === 'owner' || u.role === 'admin' || u.jabatan === 'Service'; };
  const spareparts = (outlet) => DB.barang.filter((b) => (b.sparepart || b.kat === 'service') && !b.blank && ((b.stok || {})[outlet] || 0) > 0);
  const bolehHapus = () => App.user().role === 'owner' || App.can('trx.edit');
  const noTiket = () => { let n; do { n = 'SRV-' + String(Math.floor(100000 + Math.random() * 900000)); } while (DB.serviceTiket.some((t) => t.no === n)); return n; };
  const sameDay = (iso, d) => iso && dstr(new Date(iso)) === d;

  /* bagi hasil service: laba kotor dibagi dua (teknisi / toko) */
  App.bagiService = (labaKotor) => { const bagi = labaKotor > 0 ? Math.round(labaKotor / 2) : 0; return { labaKotor, bagi, toko: labaKotor - bagi }; };

  let tab = 'antrian', q = '', rng = 'semua', page = 0;
  const PER = 10;

  App.views.service = (el) => {
    const outlet = curOutlet();
    if (!outlet) { el.innerHTML = '<div class="card"><h2>Service Center</h2><p>Pilih outlet di bagian atas untuk mulai.</p></div>'; return; }
    const today = dstr(), ym = today.slice(0, 7);
    const all = DB.serviceTiket.filter((t) => t.outletId === outlet);
    const trxM = DB.transaksi.filter((t) => t.outletId === outlet && t.menu === 'service' && t.status !== 'batal' && dstr(new Date(t.waktu)).startsWith(ym));
    const omsetH = sum(trxM.filter((t) => sameDay(t.waktu, today)), (t) => t.total);
    const masukH = all.filter((t) => sameDay(t.waktu, today) && t.status !== 'batal').length;
    const selesaiM = all.filter((t) => ['selesai', 'diambil'].includes(t.status) && (t.selesaiWaktu || t.diambilWaktu || '').slice(0, 7) === ym).length;
    const antriN = all.filter((t) => ['antrian', 'proses', 'selesai'].includes(t.status)).length;

    const from = rng === 'hari' ? today : rng === '7' ? dstr(new Date(Date.now() - 6 * 864e5)) : rng === 'bulan' ? ym + '-01' : '';
    const ql = q.trim().toLowerCase();
    let list = all.filter((t) => (tab === 'antrian' ? ['antrian', 'proses', 'selesai'].includes(t.status) : ['diambil', 'batal'].includes(t.status)))
      .filter((t) => !from || dstr(new Date(t.waktu)) >= from)
      .filter((t) => !ql || [t.no, t.nama, t.hp, t.perangkat, t.imei, App.userName(t.teknisi)].join(' ').toLowerCase().includes(ql))
      .sort((a, b) => (b.diambilWaktu || b.waktu).localeCompare(a.diambilWaktu || a.waktu));
    const pages = Math.max(1, Math.ceil(list.length / PER));
    if (page >= pages) page = pages - 1;
    const shown = list.slice(page * PER, page * PER + PER);
    const biayaOf = (t) => t.biaya || t.dp || 0;
    const showLaba = App.can('laporan');

    el.innerHTML = `<div class="sv-head"><div class="sv-title"><span class="sv-ic">${App.ic('smartphone', 22)}</span><h1>SERVICE CENTER</h1></div>
        <div class="row"><button class="btn" id="sv-wa">${App.ic('whatsapp', 15)} Template WA</button><button class="btn dark" id="sv-new">＋ Tiket baru</button></div></div>
      <div class="sv-stats">
        <div class="sv-stat"><span class="sv-lbl">Tiket hari ini</span><div class="sv-val">${masukH} <small>Unit</small></div><span class="sv-sub"><i style="background:var(--primary)"></i>Masuk antrian · ${antriN} di antrian</span><span class="sv-bg">${App.ic('smartphone', 92)}</span></div>
        <div class="sv-stat"><span class="sv-lbl">Selesai (bulan ini)</span><div class="sv-val">${selesaiM} <small>Unit</small></div><span class="sv-sub"><i style="background:var(--warn)"></i>Siap diambil / sudah diambil</span><span class="sv-bg">${App.ic('check', 92)}</span></div>
        <div class="sv-stat"><span class="sv-lbl">Omset bulanan</span><div class="sv-val">${rp(sum(trxM, (t) => t.total))}</div><span class="sv-sub"><i style="background:var(--accent)"></i>Hari ini: <b>${rp(omsetH)}</b></span><span class="sv-bg">${App.ic('wallet', 92)}</span></div>
      </div>
      <div class="card sv-bar"><div class="seg sv-tabs"><button type="button" class="${tab === 'antrian' ? 'on' : ''}" data-tab="antrian">${App.ic('clipboard', 15)} Antrian</button><button type="button" class="${tab === 'riwayat' ? 'on' : ''}" data-tab="riwayat">${App.ic('history', 15)} Riwayat</button></div>
        <span class="grow"></span>
        <select id="sv-rng" style="width:auto">${[['semua', 'Semua waktu'], ['hari', 'Hari ini'], ['7', '7 hari terakhir'], ['bulan', 'Bulan ini']].map(([v, n]) => `<option value="${v}" ${rng === v ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <input id="sv-q" placeholder="Cari tiket, pemilik, HP, unit…" value="${esc(q)}" style="width:260px"></div>
      <div class="card sv-per"><span class="sv-pic">${App.ic('calendar', 18)}</span><div><span class="sv-lbl">Periode ini</span><b>${list.length} tiket ${tab === 'antrian' ? 'dalam antrian' : 'di riwayat'}</b></div><span class="grow"></span>
        <div class="sv-tot"><span class="sv-lbl">Total unit</span><b>${list.filter((t) => t.status !== 'batal').length} Unit</b></div><div class="sv-tot"><span class="sv-lbl">Total ${tab === 'antrian' ? 'DP / estimasi' : 'omset'}</span><b>${rp(sum(list.filter((t) => t.status !== 'batal'), biayaOf))}</b></div></div>
      <div class="card" style="padding:0"><div class="tbl-wrap"><table class="t sv-t"><thead><tr><th>Tanggal</th><th>Tiket</th><th>Unit / device</th><th>Pemilik</th><th>Teknisi</th><th style="text-align:center">Status</th><th class="num">Biaya</th><th style="text-align:right">Aksi</th></tr></thead><tbody>
        ${shown.map((t) => `<tr>
          <td><span class="sv-d">${fmtTgl(t.waktu).replace(/ \d{4}$/, '')}</span><span class="small muted">${tstr(new Date(t.waktu))}</span></td>
          <td class="mono small">#${esc(t.no)}</td>
          <td><b class="sv-unit">${esc(t.perangkat)}</b>${t.keluhan ? `<div class="small muted sv-kel">${esc(t.keluhan)}</div>` : ''}</td>
          <td><b class="sv-own">${esc(t.nama)}</b><div class="small muted">${esc(t.hp || '-')}</div></td>
          <td class="small">${esc(App.userName(t.teknisi))}</td>
          <td style="text-align:center">${badge(t.status)}</td>
          <td class="num">${rp(biayaOf(t))}${!t.biaya && t.dp ? '<div class="small muted">DP</div>' : ''}${t.status === 'diambil' && showLaba && t.trxId ? (() => { const x = DB.transaksi.find((y) => y.id === t.trxId); return x ? `<div class="small muted">teknisi ${rp(x.bagiTeknisi || 0)}</div>` : ''; })() : ''}</td>
          <td><div class="row sv-act">
            ${bisaUpdate() && !['diambil', 'batal'].includes(t.status) ? `<button class="btn sm primary" data-up="${t.id}">${App.ic('wrench', 14)} Update</button>` : ''}
            <button class="ib" data-tk="${t.id}" title="Tiket / kirim WA">${App.ic('ticket', 16)}</button>
            ${t.status === 'diambil' && t.trxId ? `<button class="ib" data-nota="${t.trxId}" title="Nota pembayaran">${App.ic('receipt', 16)}</button>` : ''}
          </div></td></tr>`).join('') || `<tr><td colspan="8" class="muted" style="padding:26px;text-align:center">${tab === 'antrian' ? 'Tidak ada unit dalam antrian. Klik <b>＋ Tiket baru</b> untuk menerima unit servis.' : 'Belum ada riwayat servis.'}</td></tr>`}
      </tbody></table></div></div>
      <div class="card sv-pg"><span class="small muted">Halaman ${page + 1} dari ${pages}</span><span class="grow"></span><button class="ib" id="pg-p" ${page ? '' : 'disabled'}>‹</button><button class="ib" id="pg-n" ${page < pages - 1 ? '' : 'disabled'}>›</button></div>`;

    const re = () => App.views.service(el);
    $$('[data-tab]', el).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; page = 0; re(); }));
    $('#sv-rng', el).onchange = (e) => { rng = e.target.value; page = 0; re(); };
    const qi = $('#sv-q', el);
    let qt; qi.oninput = () => { clearTimeout(qt); qt = setTimeout(() => { q = qi.value; page = 0; re(); const v = $("#sv-q", el); v.focus(); v.setSelectionRange(v.value.length, v.value.length); }, 350); };
    $('#pg-p', el).onclick = () => { page--; re(); };
    $('#pg-n', el).onclick = () => { page++; re(); };
    $('#sv-new', el).onclick = () => formTiket(outlet, null, re);
    $('#sv-wa', el).onclick = () => templateWA();
    const tk = (id) => DB.serviceTiket.find((t) => t.id === id);
    $$('[data-up]', el).forEach((b) => (b.onclick = () => updateProgres(tk(b.dataset.up), re)));
    $$('[data-tk]', el).forEach((b) => (b.onclick = () => App.lihatTiket(tk(b.dataset.tk))));
    $$('[data-nota]', el).forEach((b) => (b.onclick = () => App.showReceipt(DB.transaksi.find((t) => t.id === b.dataset.nota))));
  };

  /* ---------- form penerimaan tiket (baru / edit) ---------- */
  function formTiket(outlet, t, done) {
    const edit = !!t;
    t = t || { nama: '', hp: '', perangkat: '', imei: '', kelengkapan: '', keluhan: '', dp: 0, dpKanal: 'cash', teknisi: (teknisiList(outlet)[0] || {}).id || '' };
    const tek = teknisiList(outlet);
    const ini = (n) => esc(String(n || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase());
    App.modal('', `<div class="sv-form"><aside class="sv-side"><span class="sv-sic">${App.ic('wrench', 22)}</span><h2>TIKET<br>SERVIS</h2><span class="sv-lbl">Penerimaan unit &amp; keluhan</span>
        <div class="sv-info"><b>${App.ic('info', 14)} Info tiket masuk</b><p>Unit servis akan terdaftar dengan nomor tiket unik. Tiket tanda terima bisa dicetak dan dikirim ke WhatsApp pelanggan setelah disimpan.</p></div></aside>
      <div class="sv-main"><div class="sv-fh"><h3>${edit ? 'EDIT TIKET #' + esc(t.no) : 'FORM PENERIMAAN TIKET'}</h3><button class="ib" data-x title="Tutup">✕</button></div>
        <div class="sv-sec">${App.ic('user', 14)} Pemilik unit perangkat</div>
        <div class="grid g2"><input id="tf-nama" placeholder="Nama pelanggan *" value="${esc(t.nama)}"><input id="tf-hp" inputmode="tel" placeholder="No. WhatsApp / HP (08xxx)" value="${esc(t.hp)}"></div>
        <div class="sv-sec">${App.ic('smartphone', 14)} Detail perangkat saat masuk</div>
        <div class="grid g2"><input id="tf-unit" placeholder="Tipe perangkat * (ctlh: Samsung A50)" value="${esc(t.perangkat)}"><input id="tf-imei" class="mono" placeholder="IMEI / No. serial (opsional)" value="${esc(t.imei)}"></div>
        <input id="tf-kel" style="margin-top:10px" placeholder="Kelengkapan unit (ctlh: unit saja / casan)" value="${esc(t.kelengkapan)}">
        <div class="sv-sec bad">${App.ic('alert', 14)} Keluhan / kerusakan unit *</div>
        <textarea id="tf-kh" rows="3" placeholder="Jelaskan detail kerusakan fisik, LCD pecah, mati total, software, atau gejala lainnya…">${esc(t.keluhan)}</textarea>
        <div class="sv-sec good">${App.ic('wallet', 14)} Down payment (DP) awal (opsional)</div>
        ${edit && t.dp ? `<p class="small muted" style="margin:0">DP ${rp(t.dp)} sudah diterima ke ${esc(App.kanalNama(t.dpKanal))} — tidak bisa diubah.</p>` : `<div class="grid g2"><label class="sv-rp"><span>Rp</span><input id="tf-dp" data-money placeholder="0" value="${t.dp ? fmtNum(t.dp) : ''}"></label><select id="tf-dpk">${App.kanalOpts(kanalBayar(), t.dpKanal)}</select></div>`}
        <div class="sv-sec">${App.ic('users', 14)} Pilih teknisi penanggung jawab</div>
        <div class="sv-tek">${tek.length ? '' : '<p class="small" style="color:var(--warn);margin:0">Belum ada akun berjabatan <b>Service</b>. Owner bisa mengaturnya di Pengaturan → Karyawan (Jabatan: Service).</p>'}${tek.map((u) => `<button type="button" class="sv-tc ${u.id === t.teknisi ? 'on' : ''}" data-tek="${u.id}"><span>${ini(u.nama)}</span><b>${esc(u.nama)}</b><small>${esc(u.jabatan || ROLE_NAMA[u.role])}</small></button>`).join('')}</div>
        <p class="small" id="tf-msg" style="color:var(--bad);min-height:16px;margin:8px 0 0"></p>
        <div class="sv-foot"><button class="btn" data-x>Batal</button><button class="btn dark" id="tf-go">${App.ic('ticket', 15)} ${edit ? 'Simpan perubahan' : 'Buat tiket servis'}</button></div></div></div>`, {
      wide: true,
      onMount: (m, close) => {
        m.classList.add('sv-modal');
        App.moneyInputs(m);
        $$('[data-x]', m).forEach((b) => (b.onclick = close));
        let tekId = t.teknisi;
        $$('[data-tek]', m).forEach((b) => (b.onclick = () => { tekId = b.dataset.tek; $$('[data-tek]', m).forEach((x) => x.classList.toggle('on', x === b)); }));
        $('#tf-go', m).onclick = () => {
          const v = (id) => $(id, m).value.trim();
          const msg = $('#tf-msg', m);
          if (!v('#tf-nama')) return (msg.textContent = 'Isi nama pelanggan.');
          if (!v('#tf-unit')) return (msg.textContent = 'Isi tipe perangkat.');
          if (!v('#tf-kh')) return (msg.textContent = 'Isi keluhan / kerusakan unit.');
          if (tek.length && !tekId) return (msg.textContent = 'Pilih teknisi penanggung jawab.');
          Object.assign(t, { nama: v('#tf-nama'), hp: v('#tf-hp'), perangkat: v('#tf-unit'), imei: v('#tf-imei'), kelengkapan: v('#tf-kel'), keluhan: v('#tf-kh'), teknisi: tekId });
          if (!edit) {
            const dp = $('#tf-dp', m) ? num($('#tf-dp', m).value) : 0;
            Object.assign(t, { id: uid(), no: noTiket(), outletId: outlet, waktu: new Date().toISOString(), oleh: App.user().id, status: 'antrian', dp, dpKanal: $('#tf-dpk', m).value });
            if (dp) { t.dpMutasi = uid(); DB.mutasiSaldo.push({ id: t.dpMutasi, outletId: outlet, userId: App.user().id, waktu: t.waktu, dari: LUAR, ke: t.dpKanal, nominal: dp, biaya: 0, ket: `DP servis #${t.no} · ${t.nama}`, ref: t.no }); }
            DB.serviceTiket.push(t);
            App.log('tiket servis', `#${t.no} ${t.perangkat} · ${t.nama}${dp ? ' · DP ' + rp(dp) : ''}`);
          } else App.log('edit tiket servis', '#' + t.no);
          App.save(); close(); done && done();
          if (!edit) App.lihatTiket(t);
        };
      },
    });
  }

  /* ---------- UPDATE PROGRESS SERVIS: antri / proses / selesai / ambil / batal + catatan teknisi ---------- */
  const STEP = [['antrian', 'clock', 'Antri'], ['proses', 'settings', 'Proses'], ['selesai', 'check', 'Selesai'], ['diambil', 'usercheck', 'Ambil'], ['batal', 'x', 'Batal']];
  function updateProgres(t, done) {
    const outlet = t.outletId;
    const parts = (t.parts || []).map((p) => ({ ...p }));
    const sp = spareparts(outlet);
    const showLaba = App.can('laporan');
    let pilih = t.status;
    const riwayat = (t.riwayat || []).slice().reverse();
    App.modal('', `<div class="up">
      <aside class="up-l">
        <div class="row" style="justify-content:space-between"><span class="up-no">#${esc(t.no)}</span><span class="up-st st-${t.status}">${(ST[t.status] || [t.status])[0]}</span></div>
        <h2>${esc(String(t.perangkat || '-').toUpperCase())}</h2>
        <div class="up-box"><span class="up-ic">${App.ic('user', 16)}</span><div><span class="sv-lbl">Pemilik unit</span><b>${esc(String(t.nama || '-').toUpperCase())}</b>${t.hp ? `<small>${esc(t.hp)}</small>` : ''}</div></div>
        <div class="up-box"><div><span class="sv-lbl" style="color:var(--bad)">${App.ic('alert', 12)} Keluhan</span><i>"${esc(t.keluhan || '-')}"</i></div></div>
        <div class="up-box"><div><span class="sv-lbl">${App.ic('box', 12)} Kelengkapan unit</span><b>${esc(String(t.kelengkapan || '-').toUpperCase())}</b></div></div>
        ${riwayat.length ? `<div class="up-hist"><span class="sv-lbl">Riwayat update</span>${riwayat.slice(0, 6).map((r) => `<div><b>${(ST[r.status] || [r.status])[0]}</b> · ${fmtTglJam(r.waktu)} · ${esc(App.userName(r.oleh))}${r.catatan ? `<br><span>${esc(r.catatan)}</span>` : ''}</div>`).join('')}</div>` : ''}
        <div class="row up-foot"><div><span class="sv-lbl">Teknisi</span><b>${esc(String(App.userName(t.teknisi) || '-').toUpperCase())}</b></div><span class="grow"></span><button type="button" class="btn sm" id="up-edit">${App.ic('edit', 14)} Edit data</button></div>
      </aside>
      <div class="up-r">
        <div class="sv-fh"><h3>${App.ic('wrench', 18)} UPDATE PROGRESS SERVIS</h3><button class="ib" data-x title="Tutup">✕</button></div>
        <div class="sv-sec">Status pengerjaan</div>
        <div class="up-steps">${STEP.map(([v, ic, n]) => `<button type="button" class="up-step ${pilih === v ? 'on' : ''} s-${v}" data-st="${v}"><span>${App.ic(ic, 16)}</span>${n}</button>`).join('')}</div>
        <div class="sv-sec">Catatan teknisi / solusi</div>
        <div class="up-note">${App.ic('edit', 16)}<input id="up-cat" placeholder="Cth: Ganti LCD, tes nyala normal…" value=""></div>
        <div id="up-biaya" class="hidden">
          <div class="grid g2" style="margin-top:12px"><label class="f">Biaya servis total ke pelanggan *<input id="up-b" class="big" data-money value="${t.biaya ? fmtNum(t.biaya) : ''}"></label>
            <label class="f">Garansi<select id="up-g">${['Tanpa garansi', '3 hari', '7 hari', '14 hari', '30 hari'].map((g) => `<option ${(t.garansi || '7 hari') === g ? 'selected' : ''}>${g}</option>`).join('')}</select></label></div>
          <label class="f" style="margin-top:8px">Sparepart dari stok (stok berkurang saat unit diambil)<span class="row"><select id="up-sp" style="flex:1"><option value="">— pilih sparepart —</option>${sp.map((b) => `<option value="${b.id}">${esc(b.nama)} · stok ${b.stok[outlet]}</option>`).join('')}</select><button type="button" class="btn sm" id="up-add">Tambah</button></span></label>
          <div id="up-parts"></div>
          <div class="sv-sum" id="up-sum"></div>
          <label class="f hidden" id="up-kw" style="margin-top:8px">Sisa pembayaran masuk ke<select id="up-k">${App.kanalOpts(kanalBayar(), 'cash')}</select></label>
        </div>
        <p class="small" id="up-msg" style="color:var(--bad);min-height:16px;margin:8px 0 0"></p>
        <div class="up-act"><button type="button" class="btn" id="up-print">${App.ic('printer', 15)} Print</button><span class="grow"></span><button type="button" class="btn" data-x>Batal</button><button type="button" class="btn dark" id="up-save">${App.ic('db', 15)} Simpan</button></div>
      </div></div>`, {
      wide: true,
      onMount: (m, close) => {
        m.classList.add('sv-modal');
        App.moneyInputs(m);
        $$('[data-x]', m).forEach((b) => (b.onclick = close));
        const msg = $('#up-msg', m);
        const modalOf = () => sum(parts, (p) => { const b = DB.barang.find((x) => x.id === p.barangId); return b ? App.fifoModal(b, outlet, p.qty) : 0; });
        const draw = () => {
          const butuh = pilih === 'selesai' || pilih === 'diambil';
          $('#up-biaya', m).classList.toggle('hidden', !butuh);
          $('#up-kw', m).classList.toggle('hidden', pilih !== 'diambil');
          $$('[data-st]', m).forEach((b) => b.classList.toggle('on', b.dataset.st === pilih));
          $('#up-save', m).innerHTML = `${App.ic('db', 15)} ${pilih === 'diambil' ? 'Simpan & bayar' : pilih === 'batal' ? 'Batalkan tiket' : 'Simpan'}`;
          if (!butuh) return;
          $('#up-parts', m).innerHTML = parts.length ? `<table class="t" style="margin-top:6px"><tbody>${parts.map((p, i) => `<tr><td>${esc(p.nama)}</td><td class="num"><input type="number" min="1" value="${p.qty}" data-q="${i}" style="width:64px"></td><td><button type="button" class="ib bad" data-rm="${i}">✕</button></td></tr>`).join('')}</tbody></table>` : '';
          $$('[data-q]', m).forEach((x) => (x.onchange = () => { parts[x.dataset.q].qty = Math.max(1, +x.value || 1); draw(); }));
          $$('[data-rm]', m).forEach((x) => (x.onclick = () => { parts.splice(+x.dataset.rm, 1); draw(); }));
          const biaya = num($('#up-b', m).value), mod = modalOf(), B = App.bagiService(biaya - mod);
          $('#up-sum', m).innerHTML = `<div class="ln"><span>Biaya servis</span><b>${rp(biaya)}</b></div>${t.dp ? `<div class="ln"><span>DP sudah dibayar</span><span>-${rp(t.dp)}</span></div>` : ''}<div class="ln tot"><span>Sisa dibayar saat ambil</span><b>${rp(Math.max(0, biaya - (t.dp || 0)))}</b></div>
            ${showLaba ? `<div class="ln small"><span class="muted">Modal sparepart</span><span>${rp(mod)}</span></div><div class="ln small"><span class="muted">Bagian teknisi (50% laba kotor)</span><span>${rp(B.bagi)}</span></div><div class="ln small"><span class="muted">Net profit toko (50%)</span><b>${rp(B.toko)}</b></div>` : ''}`;
        };
        $$('[data-st]', m).forEach((b) => (b.onclick = () => { pilih = b.dataset.st; msg.textContent = ''; draw(); }));
        $('#up-b', m).addEventListener('input', draw);
        $('#up-add', m).onclick = () => {
          const id = $('#up-sp', m).value; if (!id) return;
          const b = DB.barang.find((x) => x.id === id), c = parts.find((p) => p.barangId === id);
          if ((c ? c.qty : 0) + 1 > (b.stok[outlet] || 0)) return toast('Stok sparepart tidak cukup', 'bad');
          if (c) c.qty++; else parts.push({ barangId: id, nama: b.nama, qty: 1 });
          draw();
        };
        $('#up-print', m).onclick = () => App.lihatTiket(t);
        $('#up-edit', m).onclick = () => { close(); formTiket(outlet, t, done); };
        draw();
        $('#up-save', m).onclick = async () => {
          const cat = $('#up-cat', m).value.trim();
          const catat = () => { t.riwayat = [...(t.riwayat || []), { waktu: new Date().toISOString(), status: pilih, catatan: cat, oleh: App.user().id }]; if (cat) t.tindakan = t.tindakan ? t.tindakan + ' · ' + cat : cat; };
          if (pilih === 'batal') { close(); const ok = await hapus(t, done); if (ok) { catat(); App.save(); } return; }
          if (pilih === 'selesai' || pilih === 'diambil') {
            const biaya = num($('#up-b', m).value);
            if (!biaya) return (msg.textContent = 'Isi biaya servis.');
            if (biaya < (t.dp || 0)) return (msg.textContent = 'Biaya lebih kecil dari DP.');
            Object.assign(t, { biaya, garansi: $('#up-g', m).value, parts });
            if (!t.selesaiWaktu) t.selesaiWaktu = new Date().toISOString();
          }
          catat();
          if (pilih === 'diambil') {
            const trx = ambil(t, $('#up-k', m).value);
            if (!trx) return;
            close(); done && done(); App.showReceipt(trx); return;
          }
          if (pilih === 'proses' && !t.prosesWaktu) t.prosesWaktu = new Date().toISOString();
          t.status = pilih;
          App.log('update servis', `#${t.no} → ${(ST[pilih] || [pilih])[0]}${cat ? ': ' + cat : ''}`);
          App.save(); close(); done && done(); toast('Progres servis disimpan', 'good');
        };
      },
    });
  }

  /* buat transaksi service saat unit diambil: stok sparepart berkurang (FIFO), laba dibagi dua */
  function ambil(t, kanal) {
    const u = App.user(), outlet = t.outletId;
    for (const p of t.parts || []) { const b = DB.barang.find((x) => x.id === p.barangId); if (!b || (b.stok[outlet] || 0) < p.qty) { toast(`Stok ${p.nama} tidak cukup`, 'bad'); return null; } }
    const no = App.nextNo('SV');
    const waktu = new Date().toISOString();
    const items = (t.parts || []).map((p) => {
      const b = DB.barang.find((x) => x.id === p.barangId);
      const mod = Math.round(App.fifoModal(b, outlet, p.qty) / p.qty);
      b.stok[outlet] = (b.stok[outlet] || 0) - p.qty;
      DB.mutasiStok.push({ id: uid(), barangId: b.id, outletId: outlet, qty: -p.qty, sumber: 'service', ref: no, waktu, userId: u.id });
      return { barangId: b.id, nama: b.nama, kat: 'service', qty: p.qty, harga: 0, modal: mod };
    });
    const modal = sum(items, (i) => i.modal * i.qty);
    const B = App.bagiService(t.biaya - modal);
    const trx = { id: uid(), no, outletId: outlet, kasirId: u.id, waktu, menu: 'service', kat: 'service', nominal: t.biaya, admin: 0, modal, total: t.biaya, laba: B.toko, labaKotor: B.labaKotor, bagiTeknisi: B.bagi,
      kanalMasuk: kanal, dp: t.dp || undefined, dpKanal: t.dp ? t.dpKanal : undefined, items, hpKonsumen: t.hp, status: 'sukses', tiketId: t.id,
      service: { nama: t.nama, perangkat: t.perangkat, imei: t.imei, kelengkapan: t.kelengkapan, keluhan: t.keluhan, tindakan: t.tindakan, garansi: t.garansi, teknisi: t.teknisi, tiketNo: t.no } };
    DB.transaksi.push(trx);
    Object.assign(t, { status: 'diambil', diambilWaktu: waktu, trxId: trx.id });
    App.log('servis diambil', `#${t.no} ${trx.no} ${rp(t.biaya)} · teknisi ${rp(B.bagi)}`);
    App.save(); toast('Servis lunas & unit diambil', 'good');
    return trx;
  }

  async function hapus(t, done) {
    if (!(await App.ask(`Batalkan tiket #${t.no} (${t.perangkat} · ${t.nama})?${t.dp ? ` DP ${rp(t.dp)} dianggap dikembalikan ke pelanggan.` : ''}`, { ok: 'Batalkan tiket', danger: true }))) return false;
    t.status = 'batal'; t.batalWaktu = new Date().toISOString();
    if (t.dpMutasi) DB.mutasiSaldo = DB.mutasiSaldo.filter((x) => x.id !== t.dpMutasi);
    App.log('batal tiket servis', '#' + t.no); App.save(); done && done(); return true;
  }

  /* ---------- tiket (tanda terima) ---------- */
  App.tiketHTML = (t, logo, lebar) => {
    const T = App.tokoInfo(t.outletId);
    const row = (k, v) => `<tr><td style="padding:2px 0;color:#555;vertical-align:top;white-space:nowrap">${k}</td><td style="padding:2px 0 2px 8px;text-align:right;font-weight:600">${esc(v || '-')}</td></tr>`;
    const hr = '<div style="border-top:1.5px dashed #999;margin:10px 0"></div>';
    return `<div style="width:${lebar || '100%'};box-sizing:border-box;padding:16px 14px;background:#fff;color:#111;font-family:'JetBrains Mono',Consolas,monospace;font-size:12px;line-height:1.35">
      <div style="text-align:center"><img src="${logo}" alt="" style="width:52px;height:52px;border-radius:12px;object-fit:cover"><div style="font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:16px;margin-top:6px">${esc(T.nama.toUpperCase())}</div>
        <div style="font-size:10.5px;color:#555">${esc(T.alamat || '')}</div>${T.hp ? `<div style="font-size:10.5px;color:#555">WA ${esc(T.hp)}</div>` : ''}</div>${hr}
      <div style="text-align:center"><div style="font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;letter-spacing:.18em;font-size:13px">TIKET SERVIS</div>
        <div style="display:inline-block;margin:8px 0 4px;padding:6px 14px;border:2px solid #111;border-radius:8px;font-size:18px;font-weight:800;letter-spacing:.06em">#${esc(t.no)}</div>
        <div style="font-size:10.5px;color:#555">${fmtTglJam(t.waktu)}</div></div>${hr}
      <table style="width:100%;border-collapse:collapse;font-size:12px">${row('Pemilik', t.nama)}${row('No. HP', t.hp)}${row('Unit', t.perangkat)}${row('IMEI/SN', t.imei)}${row('Kelengkapan', t.kelengkapan)}${row('Teknisi', App.userName(t.teknisi))}${row('Status', (ST[t.status] || [t.status])[0])}</table>
      <div style="margin-top:8px;padding:8px;background:#f3f3f3;border-radius:6px"><div style="font-size:10px;font-weight:800;letter-spacing:.1em;color:#555">KELUHAN</div><div style="margin-top:2px">${esc(t.keluhan)}</div>${t.tindakan ? `<div style="font-size:10px;font-weight:800;letter-spacing:.1em;color:#555;margin-top:6px">TINDAKAN</div><div>${esc(t.tindakan)}</div>` : ''}</div>${hr}
      <table style="width:100%;border-collapse:collapse;font-size:12px">${t.biaya ? row('Biaya servis', rp(t.biaya)) : ''}${row('DP', t.dp ? rp(t.dp) + ' (' + App.kanalNama(t.dpKanal) + ')' : 'Rp0')}${t.biaya ? `<tr><td style="padding:4px 0;font-weight:800">${t.status === 'diambil' ? 'LUNAS' : 'SISA BAYAR'}</td><td style="padding:4px 0;text-align:right;font-weight:800;font-size:14px">${rp(t.status === 'diambil' ? t.biaya : Math.max(0, t.biaya - (t.dp || 0)))}</td></tr>` : ''}${t.garansi && t.biaya ? row('Garansi', t.garansi) : ''}</table>${hr}
      <div style="font-size:9.5px;color:#444;line-height:1.45"><b>KETENTUAN</b><br>1. Tunjukkan tiket ini saat pengambilan unit.<br>2. Unit yang tidak diambil lebih dari 30 hari di luar tanggung jawab toko.<br>3. Kehilangan data / memori di luar tanggung jawab toko.<br>4. Garansi tidak berlaku untuk kerusakan baru (jatuh, terkena air).</div>
      <div style="display:flex;justify-content:space-between;margin-top:14px;font-size:10px;text-align:center"><div style="width:45%">Penerima<div style="height:34px"></div><div style="border-top:1px solid #111;padding-top:2px">${esc(App.userName(t.oleh))}</div></div><div style="width:45%">Pelanggan<div style="height:34px"></div><div style="border-top:1px solid #111;padding-top:2px">${esc(t.nama)}</div></div></div>
      <div style="text-align:center;margin-top:12px;font-size:10.5px;font-weight:700">Terima kasih atas kepercayaan Anda 🙏</div></div>`;
  };
  const isiTemplate = (t) => {
    const T = App.tokoInfo(t.outletId);
    const tpl = DB.settings.waServis || DEF_WA;
    const map = { toko: T.nama, tiket: '#' + t.no, nama: t.nama, unit: t.perangkat, keluhan: t.keluhan, status: (ST[t.status] || [t.status])[0], dp: rp(t.dp || 0), biaya: t.biaya ? rp(t.biaya) : '-', sisa: t.biaya ? rp(Math.max(0, t.biaya - (t.dp || 0))) : '-', teknisi: App.userName(t.teknisi), tanggal: fmtTglJam(t.waktu) };
    return tpl.replace(/\{(\w+)\}/g, (s, k) => (k in map ? map[k] : s));
  };
  const DEF_WA = '*TIKET SERVIS — {toko}*\nNo. tiket: *{tiket}*\nTanggal: {tanggal}\nPemilik: {nama}\nUnit: {unit}\nKeluhan: {keluhan}\nDP: {dp}\nBiaya: {biaya}\nStatus: *{status}*\n\nSimpan pesan ini sebagai bukti pengambilan unit. Terima kasih 🙏';
  function templateWA() {
    App.modal('Template WA tiket servis', `<p class="small muted" style="margin-top:0">Pesan teks yang dikirim ke WhatsApp pelanggan. Kode yang bisa dipakai: {toko} {tiket} {tanggal} {nama} {unit} {keluhan} {dp} {biaya} {sisa} {status} {teknisi}</p><textarea id="tw" rows="11" class="mono">${esc(DB.settings.waServis || DEF_WA)}</textarea>`, {
      foot: '<button class="btn" id="tw-r">Kembalikan bawaan</button><button class="btn primary" id="tw-s">Simpan</button>',
      onMount: (m, close) => { $('#tw-r', m).onclick = () => ($('#tw', m).value = DEF_WA); $('#tw-s', m).onclick = () => { DB.settings.waServis = $('#tw', m).value; App.save(); close(); toast('Template disimpan', 'good'); }; },
    });
  }
  App.lihatTiket = async (t) => {
    const logo = await App.logoDataURL(t.outletId);
    App.modal('Tiket servis #' + t.no, `<div class="sv-tprev">${App.tiketHTML(t, logo, '340px')}</div>`, {
      foot: `<button class="btn" id="lt-p">${App.ic('printer', 15)} Cetak</button><button class="btn" id="lt-i">${App.ic('download', 15)} Kirim gambar</button><button class="btn c-wa" id="lt-w">${App.ic('whatsapp', 15)} Kirim WA</button>`,
      onMount: (m) => {
        $('#lt-p', m).onclick = () => App.printHTML(App.tiketHTML(t, App.logoOf(t.outletId)), null, `tiket-${t.no}.html`);
        $('#lt-i', m).onclick = () => App.kirimLaporan('Tiket servis #' + t.no, () => App.tiketHTML(t, logo, '360px'), `tiket-${t.no}.png`, `Tiket servis #${t.no} — ${t.perangkat}`, t.hp || '');
        $('#lt-w', m).onclick = () => { const no = waNo(t.hp || ''); window.open(`https://wa.me/${no}?text=${encodeURIComponent(isiTemplate(t))}`, '_blank', 'noopener'); };
      },
    });
  };
})();
