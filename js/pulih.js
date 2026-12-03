/* Lupa PIN (mode lokal) — hanya owner: dibuka dengan KODE PEMULIHAN yang dibuat owner.
   Kode disimpan sebagai hash (tidak bisa dibaca dari data). Salah 5 kali → terkunci 10 menit. */
'use strict';
(() => {
  const norm = (c) => String(c || '').trim().toUpperCase().replace(/\s+/g, '');
  App.recoverySet = () => !!(DB && DB.settings && DB.settings.pulih && DB.settings.pulih.hash);
  App.setRecovery = async (code) => {
    const salt = uid();
    DB.settings.pulih = { salt, hash: await App.hashPin(norm(code), 'pulih-' + salt), waktu: new Date().toISOString() };
  };
  App.checkRecovery = async (code) => App.recoverySet() && (await App.hashPin(norm(code), 'pulih-' + DB.settings.pulih.salt)) === DB.settings.pulih.hash;
  App.randomRecovery = () => {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const r = crypto.getRandomValues(new Uint32Array(8));
    const s = Array.from(r, (x) => A[x % A.length]).join('');
    return `MU-${s.slice(0, 4)}-${s.slice(4)}`;
  };
  const lockKey = 'mu_lock_pulih';
  const lockInfo = () => { try { return JSON.parse(App.ls.get(lockKey) || '{}'); } catch (e) { return {}; } };
  const pinIn = (id, lbl) => `<label class="f" style="margin-top:10px">${lbl}<input id="${id}" class="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="new-password"></label>`;

  /* dialog lupa PIN dari halaman login */
  App.lupaPinLokal = (onDone) => {
    const set = App.recoverySet();
    const owners = DB.users.filter((u) => u.aktif && u.role === 'owner');
    const list = set ? DB.users.filter((u) => u.aktif) : owners;
    App.modal('Lupa PIN', `${set
      ? `<div class="alert">🔐 <div>Hanya <b>owner</b> yang bisa membuka menu ini, dengan <b>kode pemulihan</b> yang dibuat owner di Pengaturan → Lupa PIN. Owner bisa membuat PIN baru untuk akun mana pun.</div></div>
        <label class="f">Kode pemulihan owner<input id="lp-code" autocomplete="off" autocapitalize="characters" placeholder="MU-XXXX-XXXX"></label>`
      : `<div class="alert warn">⚠️ <div>Kode pemulihan <b>belum dibuat</b>. Satu kali ini PIN <b>akun Owner</b> boleh dibuat ulang, dan Anda <b>wajib membuat kode pemulihan</b> sekarang. Setelah itu menu Lupa PIN hanya bisa dibuka dengan kode tersebut.</div></div>`}
      <label class="f" style="margin-top:10px">Akun${set ? '' : ' owner'}<select id="lp-u">${list.map((u) => `<option value="${u.id}">${esc(u.nama)} — ${ROLE_NAMA[u.role]}</option>`).join('')}</select></label>
      ${pinIn('lp-p', 'PIN baru (6 angka)')}${pinIn('lp-p2', 'Ulangi PIN baru')}
      ${set ? '' : `<div class="card" style="margin:12px 0 0;padding:12px"><b>Buat kode pemulihan owner</b><p class="small muted" style="margin:4px 0 8px">Simpan baik-baik (catat / foto). Jangan diberikan ke karyawan.</p>
        <div class="row"><input id="lp-new" style="flex:1;font-family:var(--font-m)" value="${App.randomRecovery()}" autocomplete="off"><button type="button" class="btn sm" id="lp-gen">Acak</button></div>
        <label class="row small" style="margin-top:8px"><input type="checkbox" id="lp-ok"> Saya sudah mencatat kode pemulihan ini</label></div>`}
      <p class="small" id="lp-msg" style="color:var(--bad);min-height:18px"></p>`, {
      foot: '<button class="btn" data-x>Batal</button><button class="btn primary" id="lp-go">Simpan PIN baru</button>',
      onMount: (m, close) => {
        m.querySelector('[data-x]').onclick = close;
        ['#lp-p', '#lp-p2'].forEach((q) => (m.querySelector(q).oninput = (e) => (e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6))));
        const gen = $('#lp-gen', m); if (gen) gen.onclick = () => ($('#lp-new', m).value = App.randomRecovery());
        const msg = $('#lp-msg', m);
        $('#lp-go', m).onclick = async () => {
          const lk = lockInfo();
          if (Date.now() < (lk.until || 0)) return (msg.textContent = `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil((lk.until - Date.now()) / 60000)} menit.`);
          const pin = $('#lp-p', m).value;
          if (!/^\d{6}$/.test(pin)) return (msg.textContent = 'PIN harus 6 angka.');
          if (pin !== $('#lp-p2', m).value) return (msg.textContent = 'PIN tidak sama.');
          if (set) {
            if (!(await App.checkRecovery($('#lp-code', m).value))) {
              lk.n = (lk.n || 0) + 1; if (lk.n >= 5) { lk.until = Date.now() + 10 * 60000; lk.n = 0; }
              App.ls.set(lockKey, JSON.stringify(lk));
              return (msg.textContent = lk.until > Date.now() ? 'Kode salah 5 kali. Menu dikunci 10 menit.' : `Kode pemulihan salah (${lk.n}/5).`);
            }
          } else {
            const code = norm($('#lp-new', m).value);
            if (code.length < 8) return (msg.textContent = 'Kode pemulihan minimal 8 karakter.');
            if (!$('#lp-ok', m).checked) return (msg.textContent = 'Centang dulu bahwa kode pemulihan sudah dicatat.');
            await App.setRecovery(code);
          }
          const u = DB.users.find((x) => x.id === $('#lp-u', m).value);
          if (!u || (!set && u.role !== 'owner')) return (msg.textContent = 'Akun tidak valid.');
          await App.setUserPin(u, pin);
          App.ls.del ? App.ls.del(lockKey) : App.ls.set(lockKey, '{}');
          App.log('lupa PIN', `PIN ${u.nama} dibuat ulang${set ? ' dengan kode pemulihan' : ' + kode pemulihan dibuat'}`);
          App.save();
          App.ls.set('mu_last_uid', u.id);
          close(); toast(`PIN ${u.nama} sudah diganti. Silakan masuk.`, 'good'); onDone && onDone();
        };
      },
    });
  };

  /* kartu pengaturan (owner): buat / ganti kode pemulihan */
  App.pulihCard = (box) => {
    const set = App.recoverySet();
    box.innerHTML = `<div class="card"><div class="card-head"><h3>🔐 Lupa PIN — kode pemulihan owner</h3><span class="badge ${set ? 'good' : 'warn'}">${set ? 'Sudah dibuat · ' + fmtTgl(DB.settings.pulih.waktu) : 'Belum dibuat'}</span></div>
      <p class="small muted" style="margin-top:0">Menu <b>Lupa PIN?</b> di halaman login hanya bisa dibuka dengan kode ini, jadi hanya owner yang bisa membuat PIN baru. Kode disimpan teracak (hash), tidak bisa dilihat lagi — catat di tempat aman dan jangan diberikan ke karyawan.</p>
      <div class="grid g2"><label class="f">Kode pemulihan baru<span class="row"><input id="pc-c" style="flex:1;font-family:var(--font-m)" value="${App.randomRecovery()}" autocomplete="off"><button type="button" class="btn sm" id="pc-g">Acak</button></span></label>
        <label class="f">Ulangi kode<input id="pc-c2" style="font-family:var(--font-m)" autocomplete="off"></label></div>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="pc-s">${set ? 'Ganti kode pemulihan' : 'Simpan kode pemulihan'}</button><span class="small" id="pc-m"></span></div></div>`;
    $('#pc-g', box).onclick = () => { $('#pc-c', box).value = App.randomRecovery(); $('#pc-c2', box).value = ''; };
    $('#pc-s', box).onclick = async () => {
      const c = norm($('#pc-c', box).value), m = $('#pc-m', box);
      if (c.length < 8) { m.style.color = 'var(--bad)'; return (m.textContent = 'Minimal 8 karakter.'); }
      if (c !== norm($('#pc-c2', box).value)) { m.style.color = 'var(--bad)'; return (m.textContent = 'Ketik ulang kode yang sama di kolom kedua.'); }
      await App.setRecovery(c);
      App.log('kode pemulihan', set ? 'diganti' : 'dibuat'); App.save();
      toast('Kode pemulihan disimpan: ' + c, 'good');
      App.pulihCard(box);
    };
  };
})();
