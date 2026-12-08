/* Login, kerangka, navigasi */
'use strict';
(() => {
  /* menu samping dikelompokkan: [judul, [[route, ikon, nama, izin]]] */
  const NAV_GROUPS = [
    ['Operasional', [
      ['dashboard', 'dashboard', 'Dashboard', () => true],
      ['pos', 'cart', 'Kasir POS', () => App.can('pos')],
      ['bank', 'bank', 'BRILink / Bank', () => App.can('pos')],
      ['riwayat', 'history', 'Riwayat Transaksi', () => App.can('pos')],
      ['service', 'wrench', 'Service HP', () => App.can('pos')],
    ]],
    ['Ekspedisi', [
      ['scan-kirim', 'send', 'Scan Siap Kirim', () => App.can('pos')],
      ['scan-retur', 'undo', 'Scan Paket Retur', () => App.can('pos')],
      ['resi', 'truck', 'Pelacakan Resi', () => App.can('pos')],
    ]],
    ['Manajemen', [
      ['stok', 'box', 'Produk & Stok', () => App.can('stok')],
      ['pembelian', 'boxplus', 'Pembelian (Stok)', () => App.can('stok.kelola')],
      ['pelanggan', 'users', 'Pelanggan', () => App.can('pelanggan')],
      ['simulasi', 'calc', 'Simulasi Belanja', () => App.can('stok')],
    ]],
    ['Keuangan', [
      ['kas', 'book', 'Buku Kas (Laci)', () => App.can('kas')],
      ['aset', 'wallet', 'Aset Digital', () => App.can('kas')],
    ]],
    ['Admin', [
      ['laporan', 'pie', 'Laporan', () => App.can('laporan')],
      ['absensi', 'clock', 'Absensi', () => App.can('absensi')],
      ['gaji', 'cash', 'Penggajian', () => App.user().role === 'owner'],
      ['ai', 'bot', 'Ruang AI', () => App.can('ai')],
      ['pengaturan', 'settings', 'Pengaturan', () => true],
    ]],
  ];
  const NAV = NAV_GROUPS.flatMap((g) => g[1]);
  /* identitas toko di sidebar & login: outlet aktif, atau nama usaha bila "semua outlet" */
  App.tokoInfo = (oid) => {
    const o = DB.outlets.find((x) => x.id === (oid || App.outletId()));
    const z = App.USAHA[App.usaha()];
    return o ? { nama: o.nama, alamat: o.alamat || '', hp: o.hp || '' } : { nama: z.nama, alamat: App.outletsOf('all').map((x) => x.nama.replace(z.nama + ' ', '').replace('MU Komunika ', '')).join(' · '), hp: '' };
  };

  const Cloud = App.cloud;
  const isArtifact = () => Cloud && Cloud.kind === 'artifact';
  const isSupabase = () => Cloud && Cloud.on && Cloud.kind !== 'artifact';
  const splash = (msg) => { $('#app').innerHTML = `<div class="login"><div class="login-card" style="text-align:center"><img src="${App.logoOf(App.ls.get('mu_last_outlet'))}" alt="Logo MU Komunika"><p>${msg}</p></div></div>`; };
  const retryBtn = '<br><button class="btn" id="retry">Coba lagi</button>';
  const bindRetry = (fn) => { const b = $('#retry'); if (b) b.onclick = fn; };

  /* panel kiri halaman login: logo + identitas toko */
  const loginSide = () => {
    const L = $(".login"); if (!L || $(".login-side", L)) return;
    const T = DB && DB.outlets ? App.tokoInfo(App.ls.get("mu_last_outlet") || (DB.outlets[0] || {}).id) : { nama: "MU Komunika", alamat: "", hp: "" };
    L.classList.add("v3");
    L.insertAdjacentHTML("afterbegin", `<div class="login-side"><div class="ls-in"><span class="lg ls-logo"><img src="${App.logoOf(App.ls.get('mu_last_outlet'))}" alt="Logo"></span><div><h1>${esc(T.nama.toUpperCase())}</h1>${T.alamat ? `<p>${esc(T.alamat)}</p>` : ""}${T.hp ? `<p class="ls-hp">${App.ic("phone", 14)} ${esc(T.hp)}</p>` : ""}</div></div></div>`);
    const c = $(".login-card", L); if (c) c.insertAdjacentHTML("afterbegin", `<div class="lc-h">Silakan masuk</div>`);
  };

  /* ---------- login Supabase: username + PIN ---------- */
  function cloudLogin(note) {
    App.setTheme(App.ls.get('mu_last_theme') || 'sage');
    $('#app').innerHTML = `<div class="login"><div class="login-card">
      <img src="${App.logoOf(App.ls.get('mu_last_outlet'))}" alt="Logo MU Komunika">
      <p class="muted" style="text-align:center;margin-top:0">Sistem ERP Toko · Buy More, Save More</p>
      ${note ? `<div class="alert bad">${esc(note)}</div>` : ''}
      <label class="f">Username<input id="l-u" autocomplete="username" autocapitalize="none" value="${esc(App.ls.get('mu_last_user') || '')}"></label>
      <label class="f" style="margin-top:12px">PIN<input id="l-p" class="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password"></label>
      <button class="btn primary block" id="l-go" style="margin-top:16px;padding:12px">Masuk</button>
      <p class="small muted" id="l-msg" style="text-align:center;min-height:18px"></p></div></div>`;
    loginSide();
    const go = async () => {
      const u = $('#l-u').value.trim(), p = $('#l-p').value;
      if (!u || !p) return;
      $('#l-go').disabled = true; $('#l-msg').textContent = 'Masuk…';
      try { await Cloud.signIn(u, p); App.ls.set('mu_last_user', u); await cloudStart(); }
      catch (e) { $('#l-msg').textContent = e.message; $('#l-go').disabled = false; $('#l-p').value = ''; }
    };
    $('#l-go').onclick = go;
    $('#l-p').onkeydown = (e) => { if (e.key === 'Enter') go(); };
    ($('#l-u').value ? $('#l-p') : $('#l-u')).focus();
  }
  async function cloudStart() {
    splash('Memuat data toko…');
    let res;
    try { res = await Cloud.boot(); }
    catch (e) { splash(`Gagal memuat data: ${esc(e.message)}${retryBtn}`); bindRetry(() => location.reload()); return; }
    if (res === 'bootstrap') return bootstrapScreen();
    if (res === 'noprofile') { await Cloud.signOut(); return cloudLogin('Akun ini belum terdaftar sebagai karyawan aktif. Hubungi owner.'); }
    afterLogin(App.user());
  }
  function bootstrapScreen() {
    $('#app').innerHTML = `<div class="login"><div class="login-card"><img src="${App.logoOf(App.ls.get('mu_last_outlet'))}" alt="Logo MU Komunika">
      <h2 style="text-align:center">Inisialisasi toko</h2><p class="small muted">Belum ada owner di database. Akun yang sedang login akan menjadi <b>Owner</b>, dan data awal (2 outlet, kanal, server pulsa, tarif admin, produk & barang contoh) akan dibuat.</p>
      <label class="f">Nama owner<input id="b-n" value="Owner"></label>
      <button class="btn primary block" id="b-go" style="margin-top:14px;padding:12px">Mulai</button><p class="small muted" id="b-msg"></p></div></div>`;
    $('#b-go').onclick = async () => {
      $('#b-go').disabled = true; $('#b-msg').textContent = 'Menyiapkan data…';
      try { await Cloud.bootstrap($('#b-n').value.trim() || 'Owner'); App.go('pengaturan'); start(); toast('Toko siap. Tambahkan karyawan di Pengaturan → Karyawan.', 'good'); }
      catch (e) { $('#b-msg').textContent = e.message; $('#b-go').disabled = false; }
    };
  }

  /* ---------- halaman Claude: inisialisasi oleh owner ---------- */
  function artifactBootstrap() {
    if (!Cloud.isOwnerViewer) {
      splash('Toko belum disiapkan. Pemilik halaman perlu membukanya terlebih dahulu untuk inisialisasi.');
      return;
    }
    $('#app').innerHTML = `<div class="login"><div class="login-card"><img src="${App.logoOf(App.ls.get('mu_last_outlet'))}" alt="Logo MU Komunika">
      <h2 style="text-align:center">Selamat datang 👋</h2>
      <p class="small muted">Database toko masih kosong. Klik <b>Mulai</b> untuk membuat data awal: 2 outlet (Cipondoh & Cipacing), 5 karyawan, kanal bank/e-wallet, server pulsa, tarif admin, serta produk & barang contoh. Semua bisa diubah nanti.</p>
      <label class="f">Nama owner<input id="b-n" value="Owner"></label>
      <label class="f" style="margin-top:10px">Buat PIN owner (6 angka)<input id="b-p" class="pin" type="password" inputmode="numeric" maxlength="6"></label>
      <label class="f" style="margin-top:10px">Ulangi PIN<input id="b-p2" class="pin" type="password" inputmode="numeric" maxlength="6"></label>
      <button class="btn primary block" id="b-go" style="margin-top:14px;padding:12px">Mulai</button><p class="small muted" id="b-msg"></p></div></div>`;
    $('#b-go').onclick = async () => {
      const pin = $('#b-p').value;
      if (!/^\d{6}$/.test(pin)) return ($('#b-msg').textContent = 'PIN harus 6 angka.');
      if (pin !== $('#b-p2').value) return ($('#b-msg').textContent = 'PIN tidak sama.');
      $('#b-go').disabled = true;
      try {
        const owner = await Cloud.bootstrap($('#b-n').value.trim() || 'Owner', pin, (p) => ($('#b-msg').textContent = `Menyimpan data awal… ${p}%`));
        App.ss.set('mu_uid', owner.id);
        afterLogin(owner, 'pengaturan');
        toast('Toko siap. Atur PIN tiap karyawan di Pengaturan → Karyawan.', 'good');
      } catch (e) { $('#b-msg').textContent = e.message; $('#b-go').disabled = false; }
    };
  }

  function afterLogin(u, route) {
    App.ls.set('mu_last_theme', u.theme || 'sage');
    App.ls.set('mu_last_uid', u.id); App.ls.set('mu_last_outlet', u.outletId || '');
    if (isArtifact()) Cloud.onLogin(u);
    App.log('login', u.nama); App.save();
    if (route) App.go(route); else if (!location.hash) App.go('dashboard');
    start();
  }

  /* ---------- login lokal & halaman Claude: pilih nama + PIN ---------- */
  function login() {
    if (isSupabase()) return cloudLogin();
    App.setTheme(App.ls.get('mu_last_theme') || 'sage');
    let lock = {};
    try { lock = JSON.parse(App.ls.get('mu_lock') || '{}'); } catch (e) {}
    const users = DB.users.filter((u) => u.aktif && App.hasPin(u));
    const last = App.ls.get('mu_last_uid');
    $('#app').innerHTML = `<div class="login"><div class="login-card">
      <img src="${App.logoOf(App.ls.get('mu_last_outlet'))}" alt="Logo MU Komunika">
      <p class="muted" style="text-align:center;margin-top:0">Sistem ERP Toko · ${esc(DB.settings.slogan)}</p>
      ${!isArtifact() && !DB.log.some((x) => x.aksi === 'login') ? `<div class="alert warn" style="text-align:left">⚠️ <div><b>Data toko di browser ini masih data baru / contoh.</b> Kalau sebelumnya sudah ada karyawan &amp; PIN sendiri, berarti data browser terhapus sehingga PIN lama tidak dikenali.${DB.users.some((x) => x.role === 'owner' && x.pin === '123456') ? ' Akun contoh: <b>Owner</b>, PIN <b>123456</b>.' : ''}<br><label class="btn sm" style="margin-top:8px">⬆️ Pulihkan dari file backup<input type="file" accept=".json" id="l-rest" class="hidden"></label></div></div>` : ''}
      ${Cloud && Cloud.readOnly ? '<div class="alert warn">Akun Claude ini hanya bisa melihat. Minta owner membagikan halaman sebagai <b>Contributor</b> agar bisa menyimpan transaksi.</div>' : ''}
      <label class="f">Nama pengguna<select id="l-u">${DB.outlets.map((o) => `<optgroup label="${esc(o.nama)}">${users.filter((u) => u.outletId === o.id).map((u) => `<option value="${u.id}" ${u.id === last ? 'selected' : ''}>${esc(u.nama)} — ${ROLE_NAMA[u.role]}</option>`).join('')}</optgroup>`).join('')}</select></label>
      <label class="f" style="margin-top:12px">PIN<span style="display:flex;gap:6px"><input id="l-p" class="pin" style="flex:1" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="current-password" placeholder="6 angka"><button type="button" class="btn" id="l-eye" aria-label="Tampilkan PIN" title="Tampilkan / sembunyikan PIN">👁</button></span></label>
      <button class="btn primary block" id="l-go" style="margin-top:16px;padding:12px">Masuk</button>
      <p class="small muted" id="l-msg" style="text-align:center;min-height:18px"></p>
      <p style="text-align:center;margin:0 0 6px"><a href="#" id="l-forgot" class="small"><b>Lupa PIN?</b></a></p>
      ${isArtifact() ? '<p class="small muted" style="text-align:center">Karyawan yang belum muncul: owner perlu membuat PIN-nya di Pengaturan → Karyawan.</p>' : ''}
    </div></div>`;
    loginSide();
    const go = async () => {
      const id = $('#l-u').value;
      const l = lock[id] || { n: 0, until: 0 };
      if (Date.now() < l.until) return ($('#l-msg').textContent = `Terkunci. Coba lagi dalam ${Math.ceil((l.until - Date.now()) / 60000)} menit.`);
      const u = DB.users.find((x) => x.id === id);
      if (u && (await App.checkPin(u, $('#l-p').value))) {
        delete lock[id]; App.ls.set('mu_lock', JSON.stringify(lock));
        App.ss.set('mu_uid', u.id);
        afterLogin(u, 'dashboard');
      } else {
        l.n++; if (l.n >= 5) { l.until = Date.now() + 5 * 60000; l.n = 0; }
        lock[id] = l; App.ls.set('mu_lock', JSON.stringify(lock));
        $('#l-msg').textContent = l.until > Date.now() ? 'Salah 5 kali. Akun dikunci 5 menit.' : `PIN salah (${l.n}/5).`;
        $('#l-p').value = '';
      }
    };
    $('#l-go').onclick = go;
    if ($('#l-rest')) $('#l-rest').onchange = (e) => { const f = e.target.files[0]; if (f) App.pulihkanBackup(f); };
    $('#l-p').onkeydown = (e) => { if (e.key === 'Enter') go(); };
    $('#l-p').oninput = (e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); if (v !== e.target.value) e.target.value = v; };
    $('#l-eye').onclick = () => { const i = $('#l-p'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; $('#l-eye').textContent = show ? '🙈' : '👁'; i.focus(); };
    if ($('#l-forgot')) $('#l-forgot').onclick = (e) => { e.preventDefault(); resetPin($('#l-u').value); };
    if (!users.length) $('#l-msg').textContent = 'Belum ada pengguna dengan PIN.';
    setTimeout(() => $('#l-p') && $('#l-p').focus(), 50);
  }

  /* lupa PIN: hanya pemilik halaman Claude (dicek oleh Claude, bukan oleh PIN) yang boleh membuat PIN baru */
  function resetPin(id) {
    if (!isArtifact()) return App.lupaPinLokal(() => login());
    if (!Cloud || !Cloud.isOwnerViewer) return App.modal('Lupa PIN', '<p>Hanya <b>pemilik halaman</b> (akun Claude yang membuat aplikasi ini) yang bisa mengatur ulang PIN. Minta owner membuka halaman ini, lalu klik <b>Lupa PIN?</b>.</p>');
    if (Cloud.readOnly) return App.modal('Lupa PIN', '<p>Akun ini hanya bisa melihat, jadi PIN tidak bisa diubah.</p>');
    const list = DB.users.filter((u) => u.aktif);
    const def = id || (list.find((u) => u.role === 'owner') || {}).id;
    App.modal('Atur ulang PIN', `<p class="small muted" style="margin-top:0">Anda masuk ke Claude sebagai pemilik halaman, jadi boleh membuat PIN baru tanpa PIN lama.</p>
      <label class="f">Pengguna<select id="r-u">${list.map((u) => `<option value="${u.id}" ${u.id === def ? 'selected' : ''}>${esc(u.nama)} — ${ROLE_NAMA[u.role]}</option>`).join('')}</select></label>
      <label class="f" style="margin-top:10px">PIN baru (6 angka)<input id="r-p" class="pin" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="new-password"></label>
      <label class="f" style="margin-top:10px">Ulangi PIN baru<input id="r-p2" class="pin" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="new-password"></label>
      <p class="small" id="r-msg" style="color:var(--bad);min-height:18px"></p>`, {
      foot: '<button class="btn" data-x>Batal</button><button class="btn primary" id="r-go">Simpan PIN baru</button>',
      onMount: (m, close) => {
        m.querySelector('[data-x]').onclick = close;
        ['#r-p', '#r-p2'].forEach((q) => (m.querySelector(q).oninput = (e) => (e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6))));
        m.querySelector('#r-p').focus();
        m.querySelector('#r-go').onclick = async () => {
          const pin = m.querySelector('#r-p').value, msg = m.querySelector('#r-msg');
          if (!/^\d{6}$/.test(pin)) return (msg.textContent = 'PIN harus 6 angka.');
          if (pin !== m.querySelector('#r-p2').value) return (msg.textContent = 'PIN tidak sama.');
          const u = DB.users.find((x) => x.id === m.querySelector('#r-u').value);
          if (!u) return;
          m.querySelector('#r-go').disabled = true; msg.style.color = 'var(--muted)'; msg.textContent = 'Menyimpan…';
          await App.setUserPin(u, pin);
          App.log('reset PIN (pemilik halaman)', u.nama); App.save();
          const ok = Cloud.flush ? await Cloud.flush() : true;
          if (!ok) { m.querySelector('#r-go').disabled = false; msg.style.color = 'var(--bad)'; return (msg.textContent = 'Belum tersimpan. Coba lagi sebentar.'); }
          try { const lk = JSON.parse(App.ls.get('mu_lock') || '{}'); delete lk[u.id]; App.ls.set('mu_lock', JSON.stringify(lk)); } catch (e) {}
          App.ls.set('mu_last_uid', u.id); App.ls.set('mu_last_outlet', u.outletId || '');
          close(); toast(`PIN ${u.nama} sudah diganti. Silakan masuk.`, 'good'); login();
        };
      },
    });
  }

  function shell() {
    const u = App.user();
    App.setTheme(u.theme);
    const T = App.tokoInfo();
    /* pemilih outlet / pembukuan (di kiri, sebelah tombol menu) */
    const pilihanOutlet = Object.entries(App.USAHA).filter(([z]) => !u.usahaAkses || z === u.usahaAkses).map(([z, U]) => ({ z, U, outs: DB.outlets.filter((o) => (o.usaha || 'mu') === z) }));
    const curO = App.outletId(), curZ = App.usaha();
    const labelCur = curO === 'all' ? 'Semua outlet' : (DB.outlets.find((o) => o.id === curO) || {}).nama || '-';
    const outletSel = u.role === 'owner'
      ? `<div class="os" id="os"><button type="button" class="os-btn" id="os-btn" aria-haspopup="listbox" aria-expanded="false" title="Pilih outlet / pembukuan">
          <span class="os-logo"><img src="${App.logoOf(curO)}" alt=""></span>
          <span class="os-tx"><small>${esc(App.USAHA[curZ].nama)}</small><b>${esc(labelCur)}</b></span>
          <span class="os-car">${App.ic('chevl', 14)}</span></button>
        <div class="os-pop" id="os-pop" role="listbox" hidden>
          ${pilihanOutlet.map(({ z, U, outs }) => `<div class="os-grp"><div class="os-gh"><img src="${U.logo}" alt=""><span>Pembukuan</span><b>${esc(U.nama)}</b></div>
            <button type="button" class="os-it ${curO === 'all' && curZ === z ? 'on' : ''}" data-os="all:${z}" role="option"><span class="os-ic">${App.ic('layers', 16)}</span><span class="os-nm"><b>Semua outlet</b><small>${outs.length} outlet · laporan gabungan</small></span><span class="os-ck">${App.ic('check', 15)}</span></button>
            ${outs.map((o) => `<button type="button" class="os-it ${curO === o.id ? 'on' : ''}" data-os="${o.id}" role="option"><span class="os-ic">${App.ic('bank', 16)}</span><span class="os-nm"><b>${esc(o.nama.replace(U.nama + ' ', '').replace('MU Komunika ', '') || o.nama)}</b><small>${esc(o.alamat || o.nama)}</small></span><span class="os-ck">${App.ic('check', 15)}</span></button>`).join('')}</div>`).join('')}
        </div></div>`
      : `<span class="os-pill"><span class="os-logo"><img src="${App.logoOf(u.outletId)}" alt=""></span><span class="os-tx"><small>${esc(App.USAHA[App.usahaOf(u.outletId)].nama)}</small><b>${esc(App.outletName(u.outletId))}</b></span></span>`;
    $('#app').innerHTML = `<div class="shell ${App.ls.get('mu_sbmin') === '1' ? 'sb-min' : ''}" id="shell">
      <aside class="sidebar" id="sb">
        <div class="sb-brand"><span class="lg sb-logo"><img src="${App.logoOf(App.outletId())}" alt=""></span><b class="sb-name">${esc(T.nama.toUpperCase())}</b>${T.alamat ? `<span class="sb-addr">${esc(T.alamat)}</span>` : ''}${T.hp ? `<span class="sb-hp">${App.ic('phone', 12)} ${esc(T.hp)}</span>` : ''}</div>
        <nav class="nav">${NAV_GROUPS.map(([g, items]) => { const vis = items.filter((n) => n[3]()); return vis.length ? `<div class="nav-h">${g}</div>${vis.map(([id, ic, nm]) => `<a href="#${id}" data-nav="${id}"><span class="ico">${App.ic(ic, 19)}</span><span class="nm">${nm}</span></a>`).join('')}` : ''; }).join('')}</nav>
        <div class="sb-user"><span class="sb-uic">${App.ic('usercheck', 18)}</span><div class="grow"><span class="sb-lbl">Sesi aktif</span><b>${esc(u.nama)}</b> <span class="role-badge">${esc(ROLE_NAMA[u.role])}</span></div><button class="sb-out" id="logout" title="Keluar" aria-label="Keluar">${App.ic('logout', 18)}</button></div>
      </aside>
      <div class="main"><div class="topbar"><button class="tb-btn" id="mb" aria-label="Menu" title="Tampilkan / sembunyikan menu">${App.ic('chevl2', 16)}</button>${outletSel}${DB.settings.demo ? '<span class="tb-pill warn">Mode demo</span>' : ''}<span class="grow"></span>
        <div class="theme-dots" title="Ganti tema">${App.THEMES.map((t) => `<button class="theme-dot ${u.theme === t.id ? 'on' : ''}" data-th="${t.id}" title="${t.nama}" aria-label="Tema ${t.nama}" style="background:linear-gradient(135deg, ${t.c} 50%, ${t.b} 50%)"></button>`).join('')}</div>
        ${Cloud && Cloud.on ? `<span class="tb-ic" id="sync-dot" title="Cloud">${App.ic('wifi', 16)}</span>` : `<span class="tb-pill warn" title="Data hanya tersimpan di perangkat ini">${App.ic('db', 14)} Lokal</span>`}</div>
        <div class="content" id="view"></div></div></div>`;
    /* buka / tutup pemilih outlet; pilih → ganti outlet & pembukuan */
    const osBtn = $('#os-btn'), osPop = $('#os-pop');
    if (osBtn) {
      const tutup = () => { osPop.hidden = true; osBtn.setAttribute('aria-expanded', 'false'); $('#os').classList.remove('open'); };
      osBtn.onclick = (e) => { e.stopPropagation(); const buka = osPop.hidden; osPop.hidden = !buka; osBtn.setAttribute('aria-expanded', String(buka)); $('#os').classList.toggle('open', buka); };
      document.addEventListener('click', (e) => { if (!osPop.hidden && !$('#os').contains(e.target)) tutup(); });
      document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !osPop.hidden) tutup(); });
      $$('[data-os]', osPop).forEach((b) => (b.onclick = () => {
        const v = b.dataset.os;
        if (v.startsWith('all:')) { App.ss.set('mu_outlet', 'all'); App.ss.set('mu_usaha', v.slice(4)); } else { App.ss.set('mu_outlet', v); App.ss.set('mu_usaha', App.usahaOf(v)); }
        $('#app').innerHTML = ''; App.render();
      }));
    }
    $$('[data-th]').forEach((b) => (b.onclick = () => { u.theme = b.dataset.th; App.ls.set('mu_last_theme', u.theme); App.setTheme(u.theme); $$('[data-th]').forEach((x) => x.classList.toggle('on', x.dataset.th === u.theme)); App.save(); }));
    if (Cloud && Cloud.on) Cloud.setStatus(Cloud.status);
    $('#logout').onclick = async () => {
      App.log('logout', u.nama); App.save();
      if (Cloud && Cloud.on) {
        if (Cloud.status === 'offline' && !(await App.ask('Ada data yang belum tersimpan. Tetap keluar?', { ok: 'Keluar', danger: true }))) return;
        if (Cloud.flush) await Cloud.flush(); else await new Promise((r) => setTimeout(r, 600));
        await Cloud.signOut();
      }
      App.ss.del('mu_uid'); App.ss.del('mu_outlet'); location.hash = ''; login();
    };
    $('#mb').onclick = (e) => {
      e.stopPropagation();
      if (window.innerWidth <= 860) return $('#sb').classList.toggle('open');
      const sh = $('#shell'); sh.classList.toggle('sb-min'); App.ls.set('mu_sbmin', sh.classList.contains('sb-min') ? '1' : '0');
    };
    document.addEventListener('click', (e) => { const sb = $('#sb'); if (sb && sb.classList.contains('open') && !sb.contains(e.target)) sb.classList.remove('open'); });
  }

  App.render = () => {
    App.migrate();
    if (!App.user()) return login();
    if (!$('#view')) shell();
    App.onLeave.forEach((f) => f());
    let route = App.route();
    const nav = NAV.find((n) => n[0] === route);
    if (!nav || !nav[3]()) route = 'dashboard';
    $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === route));
    $('#sb') && $('#sb').classList.remove('open');
    const view = $('#view');
    try { App.views[route](view); }
    catch (e) { console.error(e); view.innerHTML = `<div class="alert bad">Terjadi kesalahan saat membuka halaman: ${esc(e.message)}</div>`; }
  };

  function start() { $('#app').innerHTML = ''; App.render(); }

  window.addEventListener('hashchange', () => App.user() && App.render());
  if (isArtifact()) {
    splash('Memuat data toko…');
    const boot = () => Cloud.init().then(() => {
      if (Cloud.empty()) { App.ss.del('mu_uid'); return artifactBootstrap(); }
      const u = App.user();
      if (u) afterLogin(u); else login();
    }).catch((e) => { splash(`Tidak bisa memuat data: ${esc(e.message)}${retryBtn}`); bindRetry(() => { splash('Memuat data toko…'); boot(); }); });
    boot();
  } else if (isSupabase()) {
    splash('Menghubungkan ke cloud…');
    Cloud.init().then((hasSession) => (hasSession ? cloudStart() : cloudLogin())).catch((e) => { splash(`Tidak bisa terhubung: ${esc(e.message)}${retryBtn}`); bindRetry(() => location.reload()); });
  } else {
    App.load();
    if (App.user()) start(); else login();
  }
})();

/* Pembaruan otomatis: cek version.txt tiap 2 menit & saat aplikasi dibuka lagi. Bila ada versi baru dan kasir
   sedang tidak sibuk (tidak ada jendela terbuka, keranjang kosong, tidak sedang mengetik) → muat ulang. */
(() => {
  const VER = window.MU_VER;
  if (!VER || !/^https?:/.test(location.protocol)) return;
  let baru = null;
  const sibuk = () => document.querySelector('.modal-bg') || (App.keranjangIsi && App.keranjangIsi()) || ['INPUT', 'TEXTAREA', 'SELECT'].includes((document.activeElement || {}).tagName) || (App.cloud && App.cloud.on && App.cloud.status === 'saving');
  const muatUlang = () => {
    if (sessionStorage.getItem('mu_ver_coba') === baru) return; /* sudah dicoba untuk versi ini, jangan berulang */
    sessionStorage.setItem('mu_ver_coba', baru);
    location.replace(location.pathname + '?v=' + baru + location.hash);
  };
  const cek = async () => {
    try {
      if (!baru) { const r = await fetch('version.txt?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) return; const v = (await r.text()).trim(); if (v && v !== VER) baru = v; }
      if (baru && !sibuk()) muatUlang();
    } catch (e) { /* offline: coba lagi nanti */ }
  };
  setInterval(cek, 120000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) cek(); });
  setTimeout(cek, 5000);
})();
