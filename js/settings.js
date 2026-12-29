/* Pengaturan */
'use strict';
(() => {
  let tab = 'tema';
  const cloudOn = () => !!(App.cloud && App.cloud.on && App.cloud.kind !== 'artifact'); /* Supabase */
  const artOn = () => !!(App.cloud && App.cloud.kind === 'artifact'); /* halaman Claude */
  App.views.pengaturan = (el) => {
    const u = App.user();
    const owner = u.role === 'owner';
    /* selain owner: hanya tarif admin, kanal & server pulsa, biaya admin server, struk, data & backup, log aktivitas */
    const tabs = owner ? [['tema', 'Tema & akun'], ['outlet', 'Outlet'], ['karyawan', 'Karyawan'], ['tarif', 'Tarif admin'], ['kanal', 'Kanal & server pulsa'], ['biayasrv', 'Biaya admin server'], ['struk', 'Struk'], ['ai', 'Ruang AI'], ...(u.usahaAkses ? [] : [['data', 'Data & backup']]), ...(cloudOn() || artOn() ? [] : [['pulih', 'Lupa PIN']]), ['log', 'Log aktivitas']]
      : [['tarif', 'Tarif admin'], ['kanal', 'Kanal & server pulsa'], ['biayasrv', 'Biaya admin server'], ['struk', 'Struk'], ['data', 'Data & backup'], ['log', 'Log aktivitas']];
    if (!tabs.some((t) => t[0] === tab)) tab = tabs[0][0];
    el.innerHTML = `<div class="card-head"><h1>Pengaturan</h1><div class="chips">${tabs.map(([k, n]) => `<span class="chip ${tab === k ? 'on' : ''}" data-t="${k}">${n}</span>`).join('')}</div></div><div id="set"></div>`;
    $$('[data-t]', el).forEach((c) => (c.onclick = () => { tab = c.dataset.t; App.views.pengaturan(el); }));
    const box = $('#set', el);
    const rerender = () => App.views.pengaturan(el);
    ({ tema, outlet, karyawan, tarif, kanal, biayasrv, struk, ai, data, log, pulih: (b) => App.pulihCard(b) })[tab](box, u, rerender);
  };

  /* biaya admin yang dipotong aplikasi server pulsa (Sagara, Sinergi, dll) — otomatis mengurangi laba */
  function biayasrv(box, u, rerender) {
    const srv = App.kanalAktif().filter((k) => k.tipe === 'server');
    const EW = App.SERVER_FEE_EW;
    const val = (v) => (v ? fmtNum(v) : '');
    box.innerHTML = `<div class="card">
      <div class="card-head"><h3>Biaya admin dari aplikasi server</h3><button class="btn" id="bs-add">+ Server</button></div>
      <div class="alert">ℹ️ <div>Isi potongan yang dikenakan oleh aplikasi server per transaksi. Saat kasir memakai server tersebut, biaya ini <b>otomatis dipotong dari laba</b> dan dari saldo server.<br>
        Contoh: top up DANA 100.000 lewat Sagara, admin ke pelanggan Rp2.000, biaya Sagara Rp1.000 → <b>laba bersih Rp1.000</b>.<br>
        <span class="small">E-wallet: potongan per top up untuk tiap penyedia. Pulsa/PPOB: potongan tambahan per transaksi (isi 0 jika sudah termasuk di harga modal produk).</span></div></div>
      <div class="tbl-wrap"><table class="t fee-tbl"><thead><tr><th>Server</th>${EW.map((e) => `<th class="num">${esc(e)}</th>`).join('')}<th class="num">E-wallet lain</th><th class="num">Pulsa / PPOB</th></tr></thead><tbody>
      ${srv.map((k) => { const b = App.serverBiaya(k); return `<tr data-s="${k.id}"><td><b>${esc(k.nama)}</b></td>${EW.map((e) => `<td><input data-money data-ew="${esc(e)}" value="${val(b.ew[e])}" placeholder="0"></td>`).join('')}<td><input data-money data-f="ewDefault" value="${val(b.ewDefault)}" placeholder="0"></td><td><input data-money data-f="sp" value="${val(b.sp)}" placeholder="0"></td></tr>`; }).join('')}
      </tbody></table></div>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="bs-save">Simpan biaya admin server</button><span class="small muted">Berlaku untuk transaksi baru. Transaksi lama tidak berubah.</span></div></div>`;
    App.moneyInputs(box);
    $('#bs-save', box).onclick = () => {
      $$('tr[data-s]', box).forEach((tr) => {
        const k = DB.kanal.find((x) => x.id === tr.dataset.s);
        const ew = {};
        $$('[data-ew]', tr).forEach((i) => (ew[i.dataset.ew] = num(i.value)));
        k.biaya = { ew, ewDefault: num($('[data-f=ewDefault]', tr).value), sp: num($('[data-f=sp]', tr).value) };
      });
      App.log('ubah biaya admin server', ''); App.save(); toast('Biaya admin server disimpan', 'good'); rerender();
    };
    $('#bs-add', box).onclick = async () => { const nama = await App.askText('Tambah server pulsa', 'Nama server pulsa'); if (!nama) return; DB.kanal.push({ id: 'srv_' + uid(), usaha: App.usaha(), nama, tipe: 'server', mode: 'manual', biaya: { ew: {}, ewDefault: 0, sp: 0 }, api: { url: '', member: '', pin: '', password: '', template: '{url}?memberID={member}&pin={pin}&password={password}&product={kode}&dest={tujuan}&refID={ref}', snRegex: 'SN[:= ]+([A-Za-z0-9\\-/]+)', proxy: '' } }); App.save(); rerender(); };
  }

  function tema(box, u, rerender) {
    box.innerHTML = `<div class="card"><h3>Pilih tema tampilan (berlaku untuk akun Anda)</h3><div class="grid g4">${App.THEMES.map((t) => `<button class="card" data-th="${t.id}" style="cursor:pointer;text-align:left;margin:0;background:${t.c};border:2px solid ${u.theme === t.id ? t.b : '#ddd'};color:#222">
      <div style="height:34px;border-radius:8px;background:${t.b};margin-bottom:8px"></div><b>${t.nama}</b>${u.theme === t.id ? '<div class="small">✓ dipakai</div>' : ''}</button>`).join('')}</div></div>
      <div class="card"><h3>Ganti PIN</h3><div class="grid g3"><label class="f">PIN lama<input type="password" id="p-old" inputmode="numeric" maxlength="6"></label><label class="f">PIN baru (6 digit)<input type="password" id="p-new" inputmode="numeric" maxlength="6"></label><div style="align-self:end"><button class="btn primary" id="p-save">Simpan PIN</button></div></div></div>`;
    $$('[data-th]', box).forEach((b) => (b.onclick = () => { u.theme = b.dataset.th; App.setTheme(u.theme); App.save(); rerender(); }));
    $('#p-save', box).onclick = async () => {
      const n = $('#p-new', box).value;
      if (!/^\d{6}$/.test(n)) return toast('PIN baru harus 6 angka', 'bad');
      if (cloudOn()) {
        try { await App.cloud.changePin($('#p-old', box).value, n); } catch (e) { return toast(e.message, 'bad'); }
      } else {
        if (!(await App.checkPin(u, $('#p-old', box).value))) return toast('PIN lama salah', 'bad');
        await App.setUserPin(u, n);
      }
      App.log('ganti PIN', u.nama); App.save(); toast('PIN diganti', 'good'); rerender();
    };
  }

  function outlet(box, u, rerender) {
    box.innerHTML = App.outletsBoleh().map((o) => `<div class="card" data-o="${o.id}"><h3 class="row"><img src="${App.logoOf(o.id)}" alt="" style="width:34px;height:34px;border-radius:9px;object-fit:cover"> ${esc(o.nama)} <span class="badge">📒 ${esc(App.usahaInfo(o.usaha || 'mu').nama)}</span></h3><div class="grid g3">
      <label class="f">Pembukuan / usaha<select data-f="usaha">${Object.entries(App.USAHA).map(([z, U]) => `<option value="${z}" ${(o.usaha || 'mu') === z ? 'selected' : ''}>${esc(U.nama)}</option>`).join('')}</select></label>
      <label class="f">Nama outlet<input data-f="nama" value="${esc(o.nama)}"></label>
      <label class="f">Alamat (tampil di struk)<input data-f="alamat" value="${esc(o.alamat)}"></label>
      <label class="f">No. HP / WA toko<input data-f="hp" value="${esc(o.hp || '')}"></label>
      <label class="f">Latitude<input data-f="lat" value="${o.lat ?? ''}"></label>
      <label class="f">Longitude<input data-f="lng" value="${o.lng ?? ''}"></label>
      <label class="f">Radius absen (meter)<input data-f="radius" type="number" value="${o.radius}"></label>
      <label class="f">Jam masuk<input data-f="jamMasuk" type="time" value="${o.jamMasuk}"></label>
      <label class="f">Toleransi telat (menit)<input data-f="toleransi" type="number" value="${o.toleransi}"></label>
      ${App.ARTIFACT ? '' : '<div style="align-self:end" class="row"><button class="btn" data-gps>📍 Pakai lokasi saya sekarang</button></div>'}</div></div>`).join('') + `<button class="btn primary" id="o-save">Simpan outlet</button><p class="small muted">${App.ARTIFACT ? 'Di halaman Claude, GPS tidak bisa dibaca, jadi batas radius absensi tidak dipakai. Absensi tetap tercatat dengan foto selfie & jam.' : 'Kosongkan latitude/longitude untuk menonaktifkan batas radius absensi. Isi lokasi dengan membuka halaman ini dari HP saat berada di toko.'}</p>`;
    $$('[data-gps]', box).forEach((b) => (b.onclick = () => navigator.geolocation.getCurrentPosition((p) => { const c = b.closest('[data-o]'); $('[data-f=lat]', c).value = p.coords.latitude.toFixed(6); $('[data-f=lng]', c).value = p.coords.longitude.toFixed(6); toast('Lokasi terisi, klik Simpan'); }, () => toast('Lokasi tidak bisa dibaca', 'bad'))));
    $('#o-save', box).onclick = () => {
      $$('[data-o]', box).forEach((c) => {
        const o = DB.outlets.find((x) => x.id === c.dataset.o);
        $$('[data-f]', c).forEach((i) => { const f = i.dataset.f; let v = i.value.trim(); if (['lat', 'lng'].includes(f)) v = v === '' ? null : parseFloat(v); if (['radius', 'toleransi'].includes(f)) v = +v || 0; o[f] = v; });
      });
      App.log('ubah outlet', ''); App.save(); toast('Tersimpan', 'good'); rerender();
    };
  }

  function karyawan(box, u, rerender) {
    box.innerHTML = `<div class="card"><div class="card-head"><h3>Karyawan & akun</h3><button class="btn primary" id="k-add">+ Karyawan</button></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Nama</th><th>Peran</th><th>Jabatan</th><th>Outlet</th><th class="num">Gaji/hari</th><th class="num">Makan/hari</th><th>Status</th><th></th></tr></thead><tbody>
      ${App.usersTerlihat().map((x) => `<tr><td>${esc(x.nama)}${x.username ? `<div class="small muted">@${esc(x.username)}</div>` : ''}</td><td>${ROLE_NAMA[x.role]}${x.role === 'kasir' && x.aksesStok ? ' <span class="badge good">+ Stok</span>' : ''}</td><td>${esc(x.jabatan)}</td><td>${esc(App.outletName(x.outletId))}</td><td class="num">${fmtNum(x.gajiHarian)}</td><td class="num">${fmtNum(x.makanHarian)}</td><td>${x.aktif ? '<span class="badge good">Aktif</span>' : '<span class="badge">Nonaktif</span>'}${!cloudOn() && !App.hasPin(x) ? ' <span class="badge warn">PIN belum dibuat</span>' : ''}</td><td><button class="btn sm" data-e="${x.id}">Edit</button></td></tr>`).join('')}
      </tbody></table></div></div>`;
    const form = (x) => {
      const isNew = !x;
      x = x || { id: cloudOn() ? '' : uid(), nama: '', username: '', role: 'kasir', jabatan: 'Frontliner', outletId: App.outletsBoleh()[0].id, pin: '', gajiHarian: 50000, makanHarian: 15000, theme: 'sage', aktif: true, hp: '' };
      App.modal(isNew ? 'Karyawan baru' : 'Edit ' + x.nama, `<div class="grid g2">
        <label class="f">Nama<input id="e-n" value="${esc(x.nama)}"></label><label class="f">No. HP<input id="e-h" value="${esc(x.hp || '')}"></label>
        ${cloudOn() ? `<label class="f" style="grid-column:1/-1">Username login (huruf kecil/angka, tanpa spasi)<input id="e-us" autocapitalize="none" value="${esc(x.username || '')}"></label>` : ''}
        <label class="f">Peran / hak akses<select id="e-r">${Object.entries(ROLE_NAMA).map(([k, n]) => `<option value="${k}" ${x.role === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="f">Jabatan<select id="e-j">${['Frontliner', 'Service', 'Supervisor', 'Owner'].map((j) => `<option ${x.jabatan === j ? 'selected' : ''}>${j}</option>`).join('')}</select></label>
        <label class="f">Outlet<select id="e-o">${App.outletsBoleh().map((o) => `<option value="${o.id}" ${x.outletId === o.id ? 'selected' : ''}>${esc(o.nama)}</option>`).join('')}</select></label>
        ${cloudOn() && !u.usahaAkses ? `<label class="f">Akses pembukuan (owner / admin)<select id="e-ua"><option value="">Semua pembukuan</option>${Object.entries(App.USAHA).map(([z, U]) => `<option value="${z}" ${x.usahaAkses === z ? 'selected' : ''}>Hanya ${esc(U.nama)}</option>`).join('')}</select></label>` : ''}
        <label class="f">PIN login (6 angka)${isNew ? '' : ' — kosongkan jika tidak diganti'}<input id="e-p" inputmode="numeric" maxlength="6"></label>
        <label class="f">Gaji harian<input id="e-g" data-money value="${x.gajiHarian}"></label><label class="f">Uang makan harian<input id="e-m" data-money value="${x.makanHarian}"></label>
        <label class="row small"><input type="checkbox" id="e-a" ${x.aktif ? 'checked' : ''}> Aktif</label>
        <label class="row small" style="grid-column:1/-1"><input type="checkbox" id="e-stok" ${x.aksesStok ? 'checked' : ''}> Boleh tambah &amp; atur stok di outletnya (izin tambahan untuk Kasir)</label></div>`, {
        foot: '<button class="btn primary" id="e-s">Simpan</button>',
        onMount: (m, close) => {
          App.moneyInputs(m);
          $('#e-s', m).onclick = async () => {
            const pin = $('#e-p', m).value;
            if (isNew && !/^\d{6}$/.test(pin)) return toast('PIN harus 6 angka', 'bad');
            if (pin && !/^\d{6}$/.test(pin)) return toast('PIN harus 6 angka', 'bad');
            if (cloudOn()) {
              const prof = { id: x.id || undefined, username: $('#e-us', m).value.trim().toLowerCase(), nama: $('#e-n', m).value.trim(), hp: $('#e-h', m).value.trim(), role: $('#e-r', m).value, jabatan: $('#e-j', m).value, outletId: $('#e-o', m).value, gajiHarian: num($('#e-g', m).value), makanHarian: num($('#e-m', m).value), aktif: $('#e-a', m).checked, aksesStok: $('#e-stok', m).checked, usahaAkses: u.usahaAkses || ($('#e-ua', m) ? $('#e-ua', m).value : x.usahaAkses) || null };
              if (!prof.nama) return toast('Isi nama', 'bad');
              $('#e-s', m).disabled = true;
              try { await App.cloud.saveUser(prof, pin || undefined); } catch (e) { $('#e-s', m).disabled = false; return toast(e.message, 'bad'); }
              toast(isNew ? `Akun dibuat. Login: ${prof.username} + PIN` : 'Tersimpan', 'good'); close(); rerender(); return;
            }
            Object.assign(x, { nama: $('#e-n', m).value.trim(), hp: $('#e-h', m).value.trim(), role: $('#e-r', m).value, jabatan: $('#e-j', m).value, outletId: $('#e-o', m).value, gajiHarian: num($('#e-g', m).value), makanHarian: num($('#e-m', m).value), aktif: $('#e-a', m).checked, aksesStok: $('#e-stok', m).checked });
            if (!x.nama) return toast('Isi nama', 'bad');
            if (pin) await App.setUserPin(x, pin);
            if (x.id === u.id && x.role !== 'owner') return toast('Tidak bisa menurunkan peran akun sendiri', 'bad');
            if (isNew) DB.users.push(x);
            App.log(isNew ? 'karyawan baru' : 'edit karyawan', x.nama); App.save(); close(); rerender();
          };
        },
      });
    };
    $('#k-add', box).onclick = () => form(null);
    $$('[data-e]', box).forEach((b) => (b.onclick = () => form(DB.users.find((x) => x.id === b.dataset.e))));
  }

  function tarif(box, u, rerender) {
    const t = DB.tarif;
    box.innerHTML = `<div class="card"><h3>Tabel tarif biaya admin (referensi)</h3><p class="small muted">Dipakai untuk mengisi admin otomatis di kasir. Kasir tetap bisa memilih tarif lain atau mengisi custom.</p>
      <table class="t" id="tr"><thead><tr><th>Nominal dari</th><th>Sampai</th><th>Admin</th><th></th></tr></thead><tbody>${t.rows.map((r) => `<tr><td><input data-money data-f="min" value="${r.min}"></td><td><input data-money data-f="max" value="${r.max}"></td><td><input data-money data-f="fee" value="${r.fee}"></td><td><button class="btn sm danger" data-rm>×</button></td></tr>`).join('')}</tbody></table>
      <button class="btn sm" id="tr-add" style="margin-top:8px">+ Baris</button>
      <div class="grid g3" style="margin-top:14px"><label class="f">Di atas baris terakhir: tambah admin<input data-money id="st-fee" value="${t.stepFee}"></label><label class="f">setiap kelipatan nominal<input data-money id="st-nom" value="${t.stepNominal}"></label><div style="align-self:end"><button class="btn primary" id="tr-save">Simpan tarif</button></div></div>
      <div class="row" style="margin-top:14px"><label class="f">Cek tarif untuk nominal<input data-money id="tr-cek"></label><b id="tr-res" style="align-self:end"></b></div></div>`;
    App.moneyInputs(box);
    const bindRm = () => $$('[data-rm]', box).forEach((b) => (b.onclick = () => b.closest('tr').remove()));
    bindRm();
    $('#tr-add', box).onclick = () => { $('#tr tbody', box).insertAdjacentHTML('beforeend', '<tr><td><input data-money data-f="min"></td><td><input data-money data-f="max"></td><td><input data-money data-f="fee"></td><td><button class="btn sm danger" data-rm>×</button></td></tr>'); App.moneyInputs(box); bindRm(); };
    $('#tr-cek', box).oninput = (e) => ($('#tr-res', box).textContent = '→ ' + rp(App.adminFee(num(e.target.value))));
    $('#tr-save', box).onclick = () => {
      const rows = $$('#tr tbody tr', box).map((r) => ({ min: num($('[data-f=min]', r).value), max: num($('[data-f=max]', r).value), fee: num($('[data-f=fee]', r).value) })).filter((r) => r.max >= r.min && r.max).sort((a, b) => a.min - b.min);
      if (!rows.length) return toast('Minimal satu baris', 'bad');
      DB.tarif = { rows, stepFee: num($('#st-fee', box).value), stepNominal: num($('#st-nom', box).value) || 1000000 };
      App.log('ubah tarif admin', ''); App.save(); toast('Tarif disimpan', 'good'); rerender();
    };
  }

  function kanal(box, u, rerender) {
    const srv = App.kanalAktif().filter((k) => k.tipe === 'server');
    box.innerHTML = `<div class="card"><div class="card-head"><h3>Kanal saldo (rekening, e-wallet, EDC)</h3><button class="btn" id="kn-add">+ Kanal</button></div><div class="chips">${App.kanalAktif().filter((k) => k.tipe !== 'server').map((k) => `<span class="chip">${esc(k.nama)} · ${k.tipe}</span>`).join('')}</div></div>
      <div class="card"><div class="card-head"><h3>Server pulsa</h3><button class="btn" id="sv-add">+ Server</button></div>
      <div class="alert">ℹ️ <div><b>Manual</b>: transaksi dilakukan di aplikasi server, kasir mengisi SN/token. <b>Terhubung (API)</b>: website mengirim transaksi langsung ke server (format H2H/OtomaX, bisa diubah di template). <b>Simulasi</b>: untuk latihan tanpa memotong saldo.<br>Kebanyakan server menolak akses langsung dari browser (CORS) dan mewajibkan IP terdaftar, jadi mode Terhubung butuh proxy di server cloud toko — isi URL proxy bila sudah ada.</div></div>
      ${srv.map((k) => `<div class="card" data-s="${k.id}" style="background:var(--surface2)"><div class="card-head"><h3>${esc(k.nama)}</h3><select data-f="mode">${[['manual', 'Manual'], ...(App.ARTIFACT ? [] : [['api', 'Terhubung (API)']]), ['demo', 'Simulasi']].map(([v, n]) => `<option value="${v}" ${k.mode === v ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="grid g3"><label class="f">URL endpoint<input data-f="url" value="${esc(k.api.url)}" placeholder="https://…"></label><label class="f">Member ID<input data-f="member" value="${esc(k.api.member)}"></label><label class="f">PIN<input type="password" data-f="pin" value="${esc(k.api.pin)}"></label>
        <label class="f">Password / key<input type="password" data-f="password" value="${esc(k.api.password)}"></label><label class="f">URL proxy (opsional)<input data-f="proxy" value="${esc(k.api.proxy || '')}"></label><label class="f">Regex SN<input data-f="snRegex" value="${esc(k.api.snRegex)}"></label>
        <label class="f" style="grid-column:1/-1">Template request<input data-f="template" value="${esc(k.api.template)}"></label></div>
        <div class="row" style="margin-top:8px"><button class="btn sm" data-test="${k.id}">Tes koneksi</button><span class="small" data-msg="${k.id}"></span></div></div>`).join('')}
      <button class="btn primary" id="sv-save">Simpan server</button><p class="small muted">${cloudOn() ? 'PIN & password dikirim ke tabel rahasia di server dan tidak bisa dibaca kembali dari aplikasi. Kosongkan kolom jika tidak ingin mengubahnya.' : 'Mode lokal: PIN & password tersimpan di perangkat ini.'}</p></div>`;
    const read = () => $$('[data-s]', box).forEach((c) => { const k = DB.kanal.find((x) => x.id === c.dataset.s); k.mode = $('[data-f=mode]', c).value; ['url', 'member', 'pin', 'password', 'proxy', 'snRegex', 'template'].forEach((f) => (k.api[f] = $(`[data-f=${f}]`, c).value.trim())); });
    if (cloudOn()) App.cloud.serverSecretStatus().then((st) => $$('[data-s]', box).forEach((c) => { const keys = st[c.dataset.s] || []; ['pin', 'password'].forEach((f) => { if (keys.includes(f)) $(`[data-f=${f}]`, c).placeholder = '•••••• tersimpan di server'; }); })).catch(() => {});
    $('#sv-save', box).onclick = async () => {
      read();
      if (cloudOn()) {
        try {
          for (const k of srv) { const sec = {}; if (k.api.pin) sec.pin = k.api.pin; if (k.api.password) sec.password = k.api.password; if (Object.keys(sec).length) await App.cloud.setServerSecret(k.id, sec); k.api.pin = ''; k.api.password = ''; }
        } catch (e) { return toast('Gagal menyimpan PIN server: ' + e.message, 'bad'); }
      }
      App.log('ubah server pulsa', ''); App.save(); toast('Tersimpan', 'good'); rerender();
    };
    $$('[data-test]', box).forEach((b) => (b.onclick = async () => { read(); const k = App.kanal(b.dataset.test); const msg = $(`[data-msg="${k.id}"]`, box); msg.textContent = 'Menghubungi…'; const r = await App.serverProcess(k, { kode: 'CEK', tujuan: '0', ref: 'TEST' + Date.now() }); msg.textContent = (r.ok ? '✅ ' : '⚠️ ') + r.raw; }));
    $('#kn-add', box).onclick = async () => {
      const nama = await App.askText('Tambah kanal', 'Nama kanal (mis. BNI, LinkAja)'); if (!nama) return;
      let tipe = (await App.askText('Tipe kanal', 'Tipe: bank / ewallet / edc / qris', { value: 'bank' })) || 'bank';
      if (!['bank', 'ewallet', 'edc', 'qris'].includes(tipe.toLowerCase())) tipe = 'bank';
      DB.kanal.splice(DB.kanal.findIndex((k) => k.tipe === 'server'), 0, { id: 'k_' + uid(), usaha: App.usaha(), nama, tipe: tipe.toLowerCase() }); App.save(); rerender();
    };
    $('#sv-add', box).onclick = async () => { const nama = await App.askText('Tambah server pulsa', 'Nama server pulsa'); if (!nama) return; DB.kanal.push({ id: 'srv_' + uid(), usaha: App.usaha(), nama, tipe: 'server', mode: 'manual', api: { url: '', member: '', pin: '', password: '', template: '{url}?memberID={member}&pin={pin}&password={password}&product={kode}&dest={tujuan}&refID={ref}', snRegex: 'SN[:= ]+([A-Za-z0-9\\-/]+)', proxy: '' } }); App.save(); rerender(); };
  }

  function struk(box, u, rerender) {
    const s = DB.settings;
    const sample = { id: 'x', no: 'TRX2611140001', outletId: DB.outlets[0].id, kasirId: u.id, waktu: new Date().toISOString(), menu: 'transfer', kat: 'admin', nominal: 1500000, admin: 7000, total: 1507000, laba: 7000, tujuan: { penyedia: 'BCA', nomor: '1234567890', atasNama: 'CONTOH NAMA', berita: 'Bayar kos' } };
    box.innerHTML = `<div class="grid g2"><div class="card"><h3>Pengaturan struk</h3>
      <label class="f">Slogan<input id="s-sl" value="${esc(s.slogan)}"></label>
      <label class="f" style="margin-top:8px">Teks penutup struk<input id="s-ft" value="${esc(s.footerStruk)}"></label>
      <label class="f" style="margin-top:8px">Lebar kertas printer USB<select id="s-k"><option value="58" ${s.kertas === '58' ? 'selected' : ''}>58 mm</option><option value="80" ${s.kertas === '80' ? 'selected' : ''}>80 mm</option></select></label>
      <p class="small muted">Printer thermal USB: pasang driver printer di komputer kasir, lalu pilih printer itu saat jendela cetak muncul. Ukuran kertas struk sudah diatur otomatis, panjangnya mengikuti isi. Klik Tes cetak untuk mencoba.</p>
      <div class="row"><button class="btn primary" id="s-save">Simpan</button><button class="btn" id="s-tes">🖨️ Tes cetak</button></div></div>
      <div class="card"><h3>Pratinjau</h3>${App.receiptHTML(sample)}</div></div>`;
    $('#s-tes', box).onclick = () => { s.kertas = $('#s-k', box).value; App.tesCetak(); };
    $('#s-save', box).onclick = () => { s.slogan = $('#s-sl', box).value; s.footerStruk = $('#s-ft', box).value; s.kertas = $('#s-k', box).value; App.save(); toast('Tersimpan', 'good'); rerender(); };
  }

  function ai(box, u, rerender) {
    const s = DB.settings;
    if (artOn()) {
      box.innerHTML = `<div class="card"><h3>Ruang AI</h3><p>Di halaman Claude, Ruang AI memakai <b>AI bawaan Claude</b> — tidak perlu API key. Saat pertama dipakai, Claude meminta izin satu kali.</p>
        <p class="small muted">AI hanya menerima ringkasan data sesuai peran pengguna (kasir tidak menerima laba & gaji orang lain). Nomor rekening pelanggan tidak pernah dikirim.</p></div>`;
      return;
    }
    if (cloudOn()) {
      box.innerHTML = `<div class="card"><h3>Ruang AI (cloud)</h3><p>API key Claude disimpan sebagai <b>secret</b> di Supabase (<code>ANTHROPIC_API_KEY</code>), tidak pernah ada di browser karyawan. Aktifkan setelah secret dipasang (lihat SETUP.md).</p>
        <label class="row"><input type="checkbox" id="ai-on" ${s.aiCloud ? 'checked' : ''}> Aktifkan Claude untuk semua pengguna (jika mati, Ruang AI memakai asisten data lokal)</label>
        <label class="f" style="margin-top:10px;max-width:360px">Model<select id="ai-m">${[['claude-opus-5-5', 'Claude Opus 5.5 (default)'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (lebih hemat)'], ['claude-haiku-5-5', 'Claude Haiku 5.5 (paling hemat)']].map(([v, n]) => `<option value="${v}" ${s.aiModel === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <p class="small muted">Nomor rekening pelanggan tidak pernah dikirim ke AI. Setiap pengguna hanya mengirim data yang boleh ia lihat.</p><button class="btn primary" id="ai-s">Simpan</button></div>`;
      $('#ai-s', box).onclick = () => { s.aiCloud = $('#ai-on', box).checked; s.aiModel = $('#ai-m', box).value; App.log('ubah pengaturan AI', ''); App.save(); toast('Tersimpan', 'good'); rerender(); };
      return;
    }
    box.innerHTML = `<div class="card"><h3>Ruang AI</h3><p>Tanpa API key, setiap pengguna tetap punya Ruang AI dengan asisten data lokal (laba, stok, saldo, absensi, gaji, tarif, SOP). Dengan API key Claude, asisten bisa menjawab pertanyaan bebas & analisis.</p>
      <div class="grid g2"><label class="f">Anthropic API key<input type="password" id="ai-k" value="${esc(s.apiKey)}" placeholder="Tempel API key milik toko"></label>
      <label class="f">Model<select id="ai-m">${[['claude-opus-5-5', 'Claude Opus 5.5 (default)'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5 (lebih hemat)'], ['claude-haiku-5-5', 'Claude Haiku 5.5 (paling hemat)']].map(([v, n]) => `<option value="${v}" ${s.aiModel === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
      <div class="alert warn" style="margin-top:10px">⚠️ <div>Di versi uji ini key disimpan di browser perangkat ini. Saat pindah ke cloud, key dipindah ke server agar tidak terlihat oleh karyawan. Nomor rekening pelanggan tidak pernah dikirim ke AI.</div></div>
      <button class="btn primary" id="ai-s">Simpan</button></div>`;
    $('#ai-s', box).onclick = () => { s.apiKey = $('#ai-k', box).value.trim(); s.aiModel = $('#ai-m', box).value; App.log('ubah pengaturan AI', ''); App.save(); toast('Tersimpan', 'good'); rerender(); };
  }

  const tombolBackup = () => `<p class="small muted">${App.user().role === 'owner' ? 'Semua data toko' : 'Data yang sedang dimuat aplikasi'} (transaksi, barang & stok, pelanggan, kas, absensi) disimpan menjadi satu file. Di PC Anda bisa memilih foldernya; di HP file masuk ke folder <b>Download</b>.</p>
    <div class="row" style="flex-wrap:wrap"><button class="btn primary" id="d-exp">💾 Simpan backup ke perangkat ini</button><span class="small muted" id="d-info">${DB.settings.lastBackup ? 'Backup terakhir: ' + fmtTglJam(DB.settings.lastBackup) : 'Belum pernah backup'}</span></div>
    <p class="small muted" style="margin-bottom:0">File ini berisi data pelanggan dan keuangan toko. Simpan di tempat aman dan jangan dibagikan.</p>`;
  const pasangBackup = (box) => {
    const b = $('#d-exp', box), info = $('#d-info', box) || { set textContent(v) {} };
    b.onclick = async () => {
      b.disabled = true;
      const r = await App.unduhBackup((t) => (info.textContent = t));
      b.disabled = false;
      if (!r) { info.textContent = 'Backup belum disimpan.'; return; }
      info.textContent = `Tersimpan: ${r.nama} (${fmtNum(Math.max(1, Math.round(r.ukuran / 1024)))} KB) · ${fmtNum(r.transaksi)} transaksi · ${fmtNum(r.barang)} barang${r.pilih ? '' : ' · cek folder Download'}`;
      toast('Backup tersimpan di perangkat ini', 'good');
    };
  };

  function data(box, u, rerender) {
    if (u.role !== 'owner') {
      /* selain owner: hanya unduh backup (pulihkan / reset / impor hanya owner) */
      box.innerHTML = `<div class="card"><h3>Backup data</h3><p class="small muted">Simpan salinan data sebagai file di perangkat yang sedang Anda pakai. Memulihkan atau mengosongkan data hanya bisa dilakukan owner.</p>${tombolBackup()}</div>`;
      pasangBackup(box);
      return;
    }
    if (cloudOn() || artOn()) {
      const where = artOn() ? 'database bersama halaman Claude ini (tersimpan selama halaman tidak dihapus)' : 'database Supabase dan dibackup otomatis harian oleh Supabase (paket berbayar). Setiap edit/hapus tercatat di tabel riwayat';
      box.innerHTML = `<div class="card"><h3>Data tersimpan online</h3><p class="small muted">Semua data tersimpan di ${where}. Aplikasi memuat ${App.cloud.loadedFrom ? 'data sejak ' + fmtTgl(App.cloud.loadedFrom) : 'data terbaru'}; laporan rentang lebih lama diambil otomatis.</p>
        </div><div class="card"><h3>Backup ke perangkat ini</h3>${tombolBackup()}</div>
        <div class="card"><h3>Impor dari versi uji (lokal)</h3><p>Pindahkan <b>data master</b> dari file backup versi lokal: outlet, kanal & server, tarif admin, produk SP, barang beserta stoknya, dan data pelanggan. Transaksi demo, kas, absensi, dan akun uji <b>tidak</b> diimpor.</p>
        <label class="btn">⬆️ Pilih file backup lokal (.json)<input type="file" accept=".json" id="d-imp" class="hidden"></label></div>`;
      pasangBackup(box);
      $('#d-imp', box).onchange = (e) => { const f = e.target.files[0]; if (!f) return; const r = new FileReader(); r.onload = async () => { try { const d = JSON.parse(r.result); if (!d.barang) throw new Error('format'); if (!(await App.ask(`Impor ${d.barang.length} barang, ${(d.produkSP || []).length} produk SP, ${(d.pelanggan || []).length} pelanggan?`, { ok: 'Impor' }))) return; const n = await App.cloud.importMaster(d); toast(`Impor selesai (${n}).`, 'good'); rerender(); } catch (x) { toast('File backup tidak valid: ' + x.message, 'bad'); } }; r.readAsText(f); };
      return;
    }
    const size = (App.ls.get(DB_KEY) || '').length;
    const nDemo = DB.transaksi.filter((t) => t.demo).length;
    box.innerHTML = `<div class="card"><h3>Backup & pemulihan</h3><p class="small muted">Ukuran data: ${(size / 1024).toFixed(0)} KB · ${fmtNum(DB.transaksi.length)} transaksi · ${DB.pelanggan.length} pelanggan.</p>
      <div class="row"><button class="btn primary" id="d-exp">💾 Simpan backup ke perangkat ini</button><label class="btn">⬆️ Pulihkan dari backup<input type="file" accept=".json" id="d-imp" class="hidden"></label></div></div>
      <div class="card"><h3>Data demo</h3><p>${nDemo ? `Ada ${fmtNum(nDemo)} transaksi demo (45 hari) beserta absensi & kas demo. Hapus sebelum mulai dipakai sungguhan.` : 'Tidak ada data demo.'}</p>
      <div class="row">${nDemo ? '<button class="btn danger" id="d-demo">Hapus semua data demo</button>' : ''}<button class="btn danger" id="d-reset">Reset total (kosongkan semua)</button></div></div>`;
    pasangBackup(box);
    $('#d-imp', box).onchange = (e) => { const f = e.target.files[0]; if (f) App.pulihkanBackup(f); };
    const d = $('#d-demo', box);
    if (d) d.onclick = async () => {
      if (!(await App.ask('Hapus semua transaksi, kas, absensi, dan kasbon demo?', { ok: 'Hapus', danger: true }))) return;
      ['transaksi', 'pengeluaran', 'shifts', 'absensi', 'kasbon'].forEach((k) => (DB[k] = DB[k].filter((x) => !x.demo)));
      DB.settings.demo = false; App.log('hapus data demo', ''); App.save(); toast('Data demo dihapus', 'good'); rerender();
    };
    $('#d-reset', box).onclick = async () => {
      if ((await App.askText('Reset total', 'Ketik HAPUS untuk mengosongkan semua data (karyawan, produk & pengaturan kembali ke awal)', { ok: 'Reset' })) !== 'HAPUS') return;
      App.ls.set(DB_KEY, JSON.stringify(App.seed(false))); App.ss.clear(); location.reload();
    };
  }

  function log(box) {
    box.innerHTML = `<div class="card"><div class="tbl-wrap"><table class="t"><thead><tr><th>Waktu</th><th>Pengguna</th><th>Aksi</th><th>Detail</th></tr></thead><tbody>${DB.log.slice().sort((a, b) => String(b.t).localeCompare(String(a.t))).slice(0, 500).map((l) => `<tr><td class="small">${fmtTglJam(l.t)}</td><td>${esc(App.userName(l.userId))}</td><td>${esc(l.aksi)}</td><td class="small">${esc(l.detail || '')}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Belum ada aktivitas.</td></tr>'}</tbody></table></div></div>`;
  }
})();
