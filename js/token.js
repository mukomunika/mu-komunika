/* Struk token listrik PLN untuk item PPOB di Kasir (server pulsa):
   catat No. meter, nama, tarif/daya, kWh dan SN token → tampil besar di struk. */
'use strict';
(() => {
  App.isTokenItem = (i) => !!(i && i.ppob && (i.token || /token|pln|listrik/i.test(i.nama || '')));
  App.tokenItem = (t) => (t && t.items ? t.items.find(App.isTokenItem) : null);
  const DAYA = ['R1/450 VA', 'R1/900 VA', 'R1M/900 VA', 'R1/1300 VA', 'R1/2200 VA', 'R2/3500 VA', 'R2/4400 VA', 'R3/5500 VA', 'B1/1300 VA', 'B1/2200 VA'];

  /* tempel pesan dari server, mis. "SN: 1234 5678 9012 3456 7890/BUDI/R1/900VA/32,5" */
  App.parseTokenMsg = (s) => {
    const txt = String(s || '');
    const d = txt.replace(/[^\d]/g, ' ').split(/\s+/).join('');
    const m = txt.match(/(\d[\d\s-]{22,40}\d)/);
    const sn = (m ? m[1].replace(/\D/g, '') : d).slice(0, 20);
    const after = m ? txt.slice(txt.indexOf(m[1]) + m[1].length) : '';
    const parts = after.split(/[\/|;]+/).map((x) => x.trim()).filter(Boolean);
    const r = { sn: sn.length >= 16 ? sn : '' };
    parts.forEach((p) => {
      if (/^(R|B|S|P|I)\d?M?$/i.test(p) || /^[RBSPI]\d?M?\s*\/?\s*\d+\s*VA$/i.test(p)) r.tarif = (r.tarif ? r.tarif + '/' : '') + p.toUpperCase();
      else if (/^\d+\s*VA$/i.test(p)) r.daya = p.toUpperCase().replace(/\s+/g, ' ');
      else if (/^\d+([.,]\d+)?\s*(kwh)?$/i.test(p)) r.kwh = p.replace(/kwh/i, '').trim();
      else if (/[a-z]/i.test(p) && !r.nama && !/sn|token|stroom/i.test(p)) r.nama = p.toUpperCase();
    });
    if (r.tarif && r.daya) { r.daya = r.tarif + '/' + r.daya; delete r.tarif; } else if (r.tarif) { r.daya = r.tarif; delete r.tarif; }
    return r;
  };

  App.formToken = (item, onDone) => {
    const tk = item.token || {};
    App.modal('⚡ Struk Token Listrik PLN', `<p class="small muted" style="margin-top:0"><b>${esc(item.nama)}</b> · ${rp(item.harga)}. Isi data dari server pulsa — SN token akan tampil besar di struk.</p>
      <label class="f">Tempel pesan dari server (opsional)<textarea id="tk-paste" rows="2" placeholder="Tempel balasan server, mis. SN:1234-5678-9012-3456-7890/BUDI/R1/900VA/32.5 — kolom di bawah terisi otomatis"></textarea></label>
      <div class="grid g2" style="margin-top:8px">
        <label class="f">No. meter / ID pelanggan<input id="tk-m" inputmode="numeric" value="${esc(tk.nomor || '')}" placeholder="Cth: 14234567890"></label>
        <label class="f">Nama pelanggan<input id="tk-n" value="${esc(tk.nama || '')}" placeholder="Nama di PLN"></label>
        <label class="f">Tarif / daya<input id="tk-d" list="tk-dl" value="${esc(tk.daya || '')}" placeholder="R1/900 VA"><datalist id="tk-dl">${DAYA.map((d) => `<option value="${d}">`).join('')}</datalist></label>
        <label class="f">Jumlah kWh<input id="tk-k" inputmode="decimal" value="${esc(tk.kwh || '')}" placeholder="Cth: 32,5"></label>
        <label class="f" style="grid-column:1/-1">SN token (20 angka)<input id="tk-s" class="tok-in" inputmode="numeric" value="${esc(fmtToken(tk.sn || ''))}" placeholder="0000-0000-0000-0000-0000" maxlength="24"></label></div>
      <p class="small" id="tk-msg" style="min-height:16px;margin:6px 0 0"></p>`, {
      foot: `<button class="btn" data-x>${item.token && item.token.sn ? 'Batal' : 'Isi nanti'}</button><button class="btn primary" id="tk-ok">Simpan SN token</button>`,
      onMount: (m, close) => {
        $('[data-x]', m).onclick = () => { close(); onDone && onDone(false); };
        const sn = $('#tk-s', m), msg = $('#tk-msg', m);
        const cek = () => { const d = sn.value.replace(/\D/g, ''); msg.style.color = d.length === 20 ? 'var(--good)' : 'var(--muted)'; msg.textContent = d.length ? `${d.length}/20 angka${d.length === 20 ? ' ✓' : ''}` : ''; };
        sn.oninput = () => { const d = sn.value.replace(/\D/g, '').slice(0, 20); sn.value = fmtToken(d); cek(); };
        $('#tk-paste', m).oninput = (e) => {
          const r = App.parseTokenMsg(e.target.value);
          if (r.sn) sn.value = fmtToken(r.sn);
          if (r.nama && !$('#tk-n', m).value) $('#tk-n', m).value = r.nama;
          if (r.daya && !$('#tk-d', m).value) $('#tk-d', m).value = r.daya;
          if (r.kwh && !$('#tk-k', m).value) $('#tk-k', m).value = r.kwh;
          const id = e.target.value.match(/\b(\d{11,12})\b/); if (id && !$('#tk-m', m).value && id[1] !== r.sn) $('#tk-m', m).value = id[1];
          cek();
        };
        cek();
        $('#tk-ok', m).onclick = () => {
          const d = sn.value.replace(/\D/g, '');
          if (d && d.length !== 20) { msg.style.color = 'var(--bad)'; msg.textContent = `SN token harus 20 angka (sekarang ${d.length}).`; return; }
          item.token = { nomor: $('#tk-m', m).value.trim(), nama: $('#tk-n', m).value.trim().toUpperCase(), daya: $('#tk-d', m).value.trim(), kwh: $('#tk-k', m).value.trim(), sn: d };
          close(); onDone && onDone(true);
        };
        setTimeout(() => (item.token && item.token.nomor ? sn : $('#tk-paste', m)).focus(), 30);
      },
    });
  };

  /* isi / ubah SN token setelah transaksi tersimpan (dari struk) */
  App.isiTokenTrx = (t) => {
    const it = App.tokenItem(t); if (!it) return;
    App.formToken(it, (ok) => {
      if (!ok) return App.showReceipt(t);
      App.log('SN token', `${t.no} ${fmtToken(it.token.sn)}`); App.save();
      App.showReceipt(t);
    });
  };
})();
