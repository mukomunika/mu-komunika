/* Kantor 3D: peta semua outlet sebagai gedung 3D (CSS 3D, tanpa library) */
'use strict';
(() => {
  const WARNA = { mu: ['#2f6b4f', '#3f8a66'], kasyaf: ['#1f4e8c', '#2f6fbf'], athallah: ['#8a3b2f', '#b5543f'] };
  const CAD = [['#5b4a8a', '#7a66b3'], ['#8a6d1f', '#b38f2f'], ['#2f6b7a', '#3f8fa3']];
  let rz = -20, tilt = 58, pilih = null, timer = 0;

  const hariIni = () => dstr();
  /* ringkasan satu outlet untuk hari ini */
  const dataOutlet = (o) => {
    const today = hariIni();
    const trx = DB.transaksi.filter((t) => t.outletId === o.id && t.status !== 'batal' && t.waktu && dstr(new Date(t.waktu)) === today);
    const omset = sum(trx, (t) => t.total || 0);
    let laba = null;
    if (App.can('laporan')) { try { laba = sum(App.report({ d1: today, d2: today, outlet: o.id }).lines, (l) => l.laba || 0); } catch (e) { laba = null; } }
    const hadir = DB.absensi.filter((a) => a.outletId === o.id && a.tanggal === today && a.masuk && !a.pulang).map((a) => App.userName(a.userId));
    /* semua karyawan outlet ini: bertugas = sudah absen masuk & belum pulang */
    const orang = DB.users.filter((u) => u.role !== 'owner' && u.aktif && u.outletId === o.id).map((u) => {
      const a = DB.absensi.find((x) => x.userId === u.id && x.tanggal === today);
      return { id: u.id, nama: u.nama, tugas: !!(a && a.masuk && !a.pulang), ket: a && a.pulang ? 'sudah pulang' : a && a.masuk ? 'sedang bertugas' : a ? a.status : 'belum absen' };
    }).sort((a, b) => b.tugas - a.tugas);
    const terakhir = trx.slice().sort((a, b) => (a.waktu < b.waktu ? 1 : -1))[0];
    const menipis = DB.barang.filter((b) => !b.blank && App.diOutlet(b, o.id) && ((b.stok || {})[o.id] || 0) <= (b.min || 0)).length;
    let kasBuka = false; try { const s = App.saldoNow(o.id).shift; kasBuka = !!(s && s.status === 'open'); } catch (e) { /* data kas belum ada */ }
    return { o, trx: trx.length, omset, laba, hadir, orang, terakhir, menipis, kasBuka };
  };
  const warnaOf = (o, i) => WARNA[o.usaha || 'mu'] || CAD[i % CAD.length];
  const pendek = (o) => o.nama.replace(/^MU Komunika /, '');

  /* miniatur karyawan di depan gedung; yang belum absen / sudah pulang tampak pudar */
  const KULIT = ['#f1c9a5', '#d9a679', '#c68e5f'], RAMBUT = ['#2b1d14', '#3b2a1e', '#1c1c22'];
  const mini = (p, i, n) => {
    const kol = Math.min(4, n - Math.floor(i / 4) * 4);
    const x = 60 + ((i % 4) - (kol - 1) / 2) * 50, y = 168 + Math.floor(i / 4) * 46;
    return `<div class="k3-org${p.tugas ? ' tugas' : ''}" style="left:${x}px;top:${y}px" title="${esc(p.nama)} · ${esc(p.ket)}"><div class="k3-org-b" style="--dl:${-(i * 0.7).toFixed(1)}s">
      <svg viewBox="0 0 24 44" width="35" height="64" aria-hidden="true"><rect x="7" y="29" width="4" height="13" rx="2" fill="#2d3748"/><rect x="13" y="29" width="4" height="13" rx="2" fill="#2d3748"/><rect x="3" y="17" width="4" height="13" rx="2" fill="${KULIT[i % 3]}"/><rect x="17" y="17" width="4" height="13" rx="2" fill="${KULIT[i % 3]}"/><rect x="5" y="15" width="14" height="17" rx="5" fill="var(--c2)"/><rect x="13" y="19" width="4" height="3" rx="1" fill="#fff"/><circle cx="12" cy="8.5" r="6" fill="${KULIT[i % 3]}"/><path d="M6 8a6 6 0 0 1 12 0c-2-2.4-4-3-6-3s-4 .6-6 3z" fill="${RAMBUT[i % 3]}"/></svg>
      <span>${esc(String(p.nama).split(' ')[0])}</span></div></div>`;
  };

  /* satu gedung: balok 3D + papan nama */
  const gedung = (d, i, x, y, maxO) => {
    const [c1, c2] = warnaOf(d.o, i);
    const h = Math.round(80 + 120 * (maxO ? d.omset / maxO : 0));
    const w = 120, dp = 100;
    const nyala = d.trx > 0 || d.kasBuka;
    return `<div class="k3-bld${pilih === d.o.id ? ' on' : ''}${nyala ? ' nyala' : ''}" data-o="${d.o.id}" style="left:${x}px;top:${y}px;width:${w}px;height:${dp}px;--h:${h}px;--c1:${c1};--c2:${c2}">
      <div class="k3-f k3-front"></div><div class="k3-f k3-back"></div><div class="k3-f k3-left"></div><div class="k3-f k3-right"></div>
      <div class="k3-f k3-roof"><img src="${esc(App.logoOf(d.o.id))}" alt=""></div>
      <div class="k3-door"></div>${d.orang.slice(0, 8).map((p, k, a) => mini(p, k, a.length)).join('')}
      <div class="k3-sign"><b>${esc(pendek(d.o))}</b><span>${rp(d.omset)}</span><i>${d.trx} trx${d.menipis ? ` · <em>${d.menipis} stok menipis</em>` : ''}</i></div>
    </div>`;
  };
  const pohon = (x, y, s = 1) => `<div class="k3-tree" style="left:${x}px;top:${y}px;--s:${s}"><span></span></div>`;

  const kartu = (d) => `<div class="card k3-card${pilih === d.o.id ? ' on' : ''}" data-k="${d.o.id}">
      <div class="k3-ch"><img src="${esc(App.logoOf(d.o.id))}" alt=""><div><b>${esc(d.o.nama)}</b><div class="small muted">${esc(App.usahaInfo(d.o.usaha || 'mu').nama)}${d.o.alamat ? ' · ' + esc(d.o.alamat) : ''}</div></div>
        <span class="badge ${d.kasBuka ? 'good' : 'warn'}">${d.kasBuka ? 'Kas buka' : 'Kas belum buka'}</span></div>
      <div class="k3-stat"><div><span>Omset hari ini</span><b>${rp(d.omset)}</b></div><div><span>Transaksi</span><b>${d.trx}</b></div>${d.laba !== null ? `<div><span>Laba</span><b>${rp(d.laba)}</b></div>` : ''}<div><span>Stok menipis</span><b class="${d.menipis ? 'st-txt-habis' : ''}">${d.menipis}</b></div></div>
      <div class="small" style="margin:8px 0">${App.ic('usercheck', 14)} ${d.hadir.length ? 'Sedang bertugas: <b>' + d.hadir.map(esc).join(', ') + '</b>' : '<span class="muted">Belum ada karyawan absen masuk</span>'}${d.terakhir ? `<div class="muted">Transaksi terakhir ${tstr(new Date(d.terakhir.waktu))} oleh ${esc(App.userName(d.terakhir.kasirId))}</div>` : ''}</div>
      <div class="row"><button class="btn primary sm" data-go="${d.o.id}" data-r="dashboard">Masuk outlet ini</button><button class="btn sm" data-go="${d.o.id}" data-r="pos">Buka Kasir</button>${d.menipis ? `<button class="btn sm" data-go="${d.o.id}" data-r="stok">Lihat stok</button>` : ''}</div>
    </div>`;

  /* pindah ke outlet lalu buka halaman tujuan */
  const masuk = (oid, r) => {
    App.ss.set('mu_outlet', oid); App.ss.set('mu_usaha', App.usahaOf(oid));
    $('#app').innerHTML = '';
    if (location.hash === '#' + r) App.render(); else location.hash = '#' + r;
  };

  App.views.kantor3d = (el) => {
    const outs = App.outletsBoleh();
    const D = outs.map(dataOutlet);
    const maxO = Math.max(0, ...D.map((d) => d.omset));
    const lebar = el.clientWidth || 900, sempit = lebar < 640;
    const kol = Math.min(sempit ? 2 : 4, Math.max(1, D.length)), bar = Math.ceil(D.length / kol);
    const GX = 220, GY = 290, W = kol * GX + 40, H = bar * GY + 20;
    const zoom = Math.max(0.4, Math.min(0.95, lebar / (W * (sempit ? 1.5 : 1.08)), 560 / H)).toFixed(2);
    const bangunan = D.map((d, i) => gedung(d, i, 50 + (i % kol) * GX, 40 + Math.floor(i / kol) * GY, maxO)).join('');
    const pohons = [pohon(14, 14), pohon(W - 30, 20, 0.8), pohon(16, H - 34, 0.9), pohon(W - 34, H - 30), pohon(W / 2, H - 22, 0.7)].join('');
    const totO = sum(D, (d) => d.omset), totT = sum(D, (d) => d.trx);
    el.innerHTML = `<div class="card-head"><h1>Kantor 3D</h1><div class="row"><span class="muted small">Total hari ini: <b>${rp(totO)}</b> · ${totT} transaksi</span></div></div>
      <div class="card k3-wrap">
        <div class="k3-stage" id="k3-stage" style="--rz:${rz}deg;--tilt:${tilt}deg;--zoom:${zoom}">
          <div class="k3-world" style="width:${W}px;height:${H}px"><div class="k3-ground"></div>${pohons}${bangunan}</div>
          <div class="k3-ctl"><button class="btn sm" id="k3-l" title="Putar kiri">⟲</button><button class="btn sm" id="k3-r" title="Putar kanan">⟳</button><button class="btn sm" id="k3-0" title="Posisi awal">Reset</button></div>
          <div class="k3-hint small">Geser untuk memutar · klik gedung untuk detail · gedung makin tinggi = omset makin besar · karyawan pudar = tidak sedang bertugas</div>
        </div>
      </div>
      <div class="k3-cards">${D.map(kartu).join('') || '<div class="card muted">Belum ada outlet.</div>'}</div>`;

    const st = $('#k3-stage', el);
    const putar = () => { st.style.setProperty('--rz', rz + 'deg'); st.style.setProperty('--tilt', tilt + 'deg'); };
    $('#k3-l', el).onclick = () => { rz -= 30; putar(); };
    $('#k3-r', el).onclick = () => { rz += 30; putar(); };
    $('#k3-0', el).onclick = () => { rz = -20; tilt = 58; putar(); };
    /* geser (mouse / jari) untuk memutar & memiringkan */
    let drag = null;
    st.onpointerdown = (e) => { if (e.target.closest('.k3-ctl')) return; drag = { x: e.clientX, y: e.clientY, rz, tilt, jauh: 0 }; };
    st.onpointermove = (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.jauh = Math.max(drag.jauh, Math.abs(dx) + Math.abs(dy));
      if (drag.jauh > 6) { if (!st.hasPointerCapture(e.pointerId)) st.setPointerCapture(e.pointerId); rz = drag.rz + dx * 0.4; tilt = Math.max(35, Math.min(72, drag.tilt - dy * 0.2)); putar(); }
    };
    const lepas = (e) => {
      if (!drag) return;
      const klik = drag.jauh <= 6; drag = null;
      if (!klik) return;
      const b = document.elementFromPoint(e.clientX, e.clientY);
      const g = b && b.closest('.k3-bld');
      if (g) { pilih = g.dataset.o; App.views.kantor3d(el); const k = $(`[data-k="${g.dataset.o}"]`, el); if (k) k.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    };
    st.onpointerup = lepas; st.onpointercancel = () => (drag = null);
    $$('[data-k]', el).forEach((k) => (k.onmouseenter = () => $$('.k3-bld', el).forEach((g) => g.classList.toggle('hl', g.dataset.o === k.dataset.k))));
    $$('[data-go]', el).forEach((b) => (b.onclick = () => masuk(b.dataset.go, b.dataset.r)));
    /* segarkan angka tiap menit selama halaman ini dibuka */
    clearInterval(timer);
    timer = setInterval(() => { if (App.route && App.route() === 'kantor3d' && $('#k3-stage') && !$('#modal-root .modal-bg')) App.views.kantor3d($('#view')); else clearInterval(timer); }, 60000);
  };
})();
