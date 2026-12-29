/* Struk: data, HTML (gaya struk bank), teks WhatsApp, gambar PNG, cetak */
'use strict';
App.footerStruk = (t) => { const f = DB.settings.footerStruk || ''; const z = App.usahaOf(t && t.outletId); return z === 'mu' ? f : f.replace(/MU Komunika/gi, App.usahaInfo(z).nama); };
App.receiptData = (t) => {
  const outlet = DB.outlets.find((o) => o.id === t.outletId) || {};
  const tj = t.tujuan || {};
  const plg = t.pelangganId ? DB.pelanggan.find((p) => p.id === t.pelangganId) : null;
  const R = { toko: outlet.nama || 'MU Komunika', alamat: outlet.alamat || '', hp: outlet.hp || '', judul: '', jenis: '', amount: t.total, token: null, rows: [], items: null, tot: [], ket: t.catatan || '' };
  const base = [['No. Ref', t.no], ['Tanggal', fmtTglJam(t.waktu)]];
  const kasir = ['Kasir', App.userName(t.kasirId)];
  switch (t.menu) {
    case 'transfer':
      Object.assign(R, { judul: 'BUKTI TRANSFER', jenis: `Transfer ke ${tj.penyedia || '-'}`, amount: t.nominal });
      R.rows = [...base, ['Bank Tujuan', tj.penyedia], ['No. Rekening', tj.nomor], ['Atas Nama', tj.atasNama], ['Dari', plg ? plg.nama : tj.pengirim || '-'], ['Berita', tj.berita || '-']];
      R.tot = [['Nominal', rp(t.nominal)], ['Biaya Admin', rp(t.admin)], ...(t.adminVia === 'split' ? [['Bayar Admin', `Tunai ${fmtNum(t.adminCash || 0)} + QRIS ${fmtNum(t.adminQris || 0)}`]] : []), ['Total Bayar', rp(t.total), 1]];
      break;
    case 'setor':
      Object.assign(R, { judul: 'BUKTI SETOR TUNAI', jenis: `Setor ke ${tj.penyedia || '-'}`, amount: t.nominal });
      R.rows = [...base, ['Bank', tj.penyedia], ['No. Rekening', tj.nomor], ['Atas Nama', tj.atasNama]];
      R.tot = [['Nominal', rp(t.nominal)], ['Biaya Admin', rp(t.admin)], ['Total Bayar', rp(t.total), 1]];
      break;
    case 'tarik':
      Object.assign(R, { judul: 'BUKTI TARIK TUNAI', jenis: `Via ${App.kanalNama(t.kanalMasuk)}`, amount: t.nominal });
      R.rows = [...base, ['Metode', App.kanalNama(t.kanalMasuk)], ['Nama', tj.atasNama || (plg && plg.nama) || '-']];
      {
        const via = t.adminVia || 'cash';
        const terima = via === 'potong' ? t.nominal - t.admin : t.nominal;
        R.amount = terima;
        R.tot = [['Nominal Tarik', rp(t.nominal)], ['Biaya Admin', rp(t.admin)], ['Bayar Admin', via === 'split' ? `Tunai ${fmtNum(t.adminCash || 0)} + QRIS ${fmtNum(t.adminQris || 0)}` : { cash: 'Tunai', lebihan: 'Transfer lebihan', potong: 'Potong dari nominal' }[via]], ['Uang Diterima', rp(terima), 1]];
      }
      break;
    case 'gestun':
      Object.assign(R, { judul: 'BUKTI GESEK TUNAI', jenis: `Via ${App.kanalNama(t.kanalMasuk)}`, amount: t.nominal - t.admin });
      R.rows = [...base, ['Metode', App.kanalNama(t.kanalMasuk)], ['Nama', tj.atasNama || '-']];
      R.tot = [['Nominal Gesek', rp(t.nominal)], ['Biaya', rp(t.admin)], ['Uang Diterima', rp(t.nominal - t.admin), 1]];
      break;
    case 'ewallet':
      Object.assign(R, { judul: 'BUKTI TOP UP E-WALLET', jenis: `Top Up ${tj.penyedia || App.kanalNama(t.kanalKeluar)}`, amount: t.nominal });
      R.rows = [...base, ['E-Wallet', tj.penyedia || App.kanalNama(t.kanalKeluar)], ['Nomor', tj.nomor], ['Atas Nama', tj.atasNama || '-']];
      R.tot = [['Nominal', rp(t.nominal)], ['Biaya Admin', rp(t.admin)], ['Total Bayar', rp(t.total), 1]];
      break;
    case 'token':
      Object.assign(R, { judul: 'TOKEN LISTRIK PLN', jenis: t.produkNama, amount: t.total, token: t.sn });
      R.rows = [...base, ['No. Meter / ID Pel', tj.nomor], ['Nama', tj.atasNama || '-'], ['Tarif / Daya', tj.daya || '-'], ['Jml kWh', tj.kwh || '-']];
      R.tot = [['Harga', rp(t.total), 1]];
      break;
    case 'tagihan':
      Object.assign(R, { judul: 'BUKTI PEMBAYARAN TAGIHAN', jenis: t.produkNama, amount: t.total });
      R.rows = [...base, ['Jenis', t.produkNama], ['ID Pelanggan', tj.nomor], ['Nama', tj.atasNama || '-'], ['Periode', tj.periode || '-'], ['No. Ref Biller', t.sn || '-']];
      R.tot = [['Tagihan', rp(t.nominal)], ['Biaya Admin', rp(t.admin)], ['Total Bayar', rp(t.total), 1]];
      break;
    case 'pulsa': case 'paket': case 'voucher':
      Object.assign(R, { judul: t.menu === 'voucher' ? 'BUKTI PEMBELIAN VOUCHER' : t.menu === 'paket' ? 'BUKTI PEMBELIAN PAKET DATA' : 'BUKTI PEMBELIAN PULSA', jenis: t.produkNama, amount: t.total });
      R.rows = [...base, ['Produk', t.produkNama], [t.menu === 'voucher' ? 'ID / Nomor' : 'Nomor Tujuan', tj.nomor], ['SN', t.sn || '-']];
      R.tot = [['Harga', rp(t.total), 1]];
      break;
    case 'barang': case 'vfisik':
      Object.assign(R, { judul: 'NOTA PEMBELIAN', jenis: `${(t.items || []).length} jenis barang`, amount: t.total });
      R.rows = [...base];
      R.items = (t.items || []).map((i) => ({ nama: i.nama, qty: i.qty, harga: i.harga }));
      {
        /* token listrik PLN dari server pulsa: SN token besar + data meter */
        const tk = App.tokenItem && App.tokenItem(t);
        if (tk && tk.token) {
          const x = tk.token;
          if ((t.items || []).length === 1) Object.assign(R, { judul: 'TOKEN LISTRIK PLN', jenis: tk.nama });
          R.token = x.sn || null;
          R.rows.push(['No. Meter / ID Pel', x.nomor || '-'], ['Nama', x.nama || '-'], ['Tarif / Daya', x.daya || '-'], ['Jml kWh', x.kwh || '-']);
        }
      }
      R.tot = [...(t.diskon ? [['Subtotal', rp(t.total + t.diskon)], ['Diskon', '-' + rp(t.diskon)]] : []), ['Total', rp(t.total), 1], ...(t.splitQris ? [['Tunai', rp(t.total - t.splitQris.amt)], ['QRIS', rp(t.splitQris.amt) + ' · ' + App.kanalNama(t.splitQris.kanal)]] : [['Bayar', rp(t.bayar || t.total)], ['Kembali', rp((t.bayar || t.total) - t.total)], ['Metode', App.kanalNama(t.kanalMasuk)]])];
      break;
    case 'service': {
      const sv = t.service || {};
      Object.assign(R, { judul: 'NOTA SERVICE', jenis: sv.perangkat, amount: t.total });
      R.rows = [...base, ...(sv.tiketNo ? [['No. Tiket', '#' + sv.tiketNo]] : []), ['Pelanggan', (plg && plg.nama) || sv.nama || '-'], ['Perangkat', sv.perangkat], ['IMEI / SN', sv.imei || '-'], ['Keluhan', sv.keluhan], ['Tindakan', sv.tindakan || '-'], ['Teknisi', App.userName(sv.teknisi)], ['Garansi', sv.garansi || '-']];
      R.items = (t.items || []).length ? t.items.map((i) => ({ nama: 'Sparepart: ' + i.nama, qty: i.qty, harga: null })) : null;
      R.tot = t.dp ? [['Biaya Service', rp(t.total)], ['DP', '-' + rp(t.dp)], ['Pelunasan', rp(t.total - t.dp), 1], ['Metode', App.kanalNama(t.kanalMasuk)]] : [['Biaya Service', rp(t.total), 1], ['Metode', App.kanalNama(t.kanalMasuk)]];
      break;
    }
    default:
      Object.assign(R, { judul: 'BUKTI TRANSAKSI', jenis: menuById(t.menu).nama });
      R.rows = base;
      R.tot = [['Total', rp(t.total), 1]];
  }
  R.rows.push(kasir);
  R.rows = R.rows.filter((r) => r[1] !== undefined && r[1] !== null && r[1] !== '');
  return R;
};

App.receiptHTML = (t) => {
  const R = App.receiptData(t);
  return `<div class="receipt">
    <div class="rh"><span class="lg"><img src="${App.logoOf(t.outletId)}" alt="Logo toko"></span><div class="tk">${esc(R.toko.toUpperCase())}</div><div class="ad">${esc(R.alamat)}${R.hp ? ' · ' + esc(R.hp) : ''}</div></div>
    <div class="st"><div class="ok">✓</div><div class="tt">TRANSAKSI BERHASIL</div><div class="jn">${esc(R.judul)}${R.jenis ? ' · ' + esc(R.jenis) : ''}</div></div>
    <div class="amt">${rp(R.amount)}</div>
    ${R.token ? `<div class="tok"><div class="l">TOKEN / STROOM</div><div class="v">${esc(fmtToken(R.token))}</div></div>` : ''}
    <div class="det">
      ${R.rows.map(([k, v]) => `<div class="r"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join('')}
      ${R.items ? R.items.map((i) => `<div class="it"><div>${esc(i.nama)}</div>${i.harga !== null ? `<div class="q"><span>${i.qty} × ${rp(i.harga)}</span><span>${rp(i.qty * i.harga)}</span></div>` : `<div class="q"><span>${i.qty} pcs</span><span></span></div>`}</div>`).join('') : ''}
      ${R.tot.map(([k, v, b]) => `<div class="r ${b ? 'tot' : ''}"><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join('')}
      ${R.ket ? `<div class="r"><span>Catatan</span><span>${esc(R.ket)}</span></div>` : ''}
    </div>
    <div class="rf">${esc(App.footerStruk(t))}<br><b>${esc(DB.settings.slogan)}</b><br>Simpan struk ini sebagai bukti transaksi yang sah.</div>
  </div>`;
};

/* struk khusus printer thermal: hitam putih, huruf tebal, lebar cetak 48mm (kertas 58) / 70mm (kertas 80) */
App.strukThermal = (t) => {
  const R = App.receiptData(t);
  const br = (k, v, b) => `<div class="tr${b ? ' tb' : ''}"><span>${esc(k)}</span><span>${esc(v)}</span></div>`;
  return `<div class="thermal">
    <div class="tc"><div class="t-toko">${esc(R.toko.toUpperCase())}</div>${R.alamat ? `<div>${esc(R.alamat)}</div>` : ''}${R.hp ? `<div>${esc(R.hp)}</div>` : ''}</div><hr>
    <div class="tc"><b>${esc(R.judul)}</b>${R.jenis && !R.items ? `<div>${esc(R.jenis)}</div>` : ''}</div>
    ${R.token ? `<div class="t-token"><div>TOKEN / STROOM</div><b>${esc(fmtToken(R.token)).replace(/^((?:[^-]+-){2}[^-]+)-/, "$1<br>")}</b></div>` : ""}<hr>
    ${R.rows.map(([k, v]) => br(k, v)).join('')}
    ${R.items && R.items.length ? '<hr>' + R.items.map((i) => `<div class="t-it"><div>${esc(i.nama)}</div>${i.harga !== null ? br(`${i.qty} x ${fmtNum(i.harga)}`, fmtNum(i.qty * i.harga)) : `<div>${i.qty} pcs</div>`}</div>`).join('') : ''}<hr>
    ${R.tot.map(([k, v, b]) => br(k, v, b)).join('')}
    ${R.ket ? `<div>Catatan: ${esc(R.ket)}</div>` : ''}<hr>
    <div class="tc">${esc(App.footerStruk(t))}<br><b>${esc(DB.settings.slogan)}</b></div>
  </div>`;
};
/* contoh struk untuk mencoba printer dari Pengaturan → Struk */
App.tesCetak = () => {
  const l = String(DB.settings.kertas) === '80' ? 80 : 58;
  App.printHTML(`<div class="thermal"><div class="tc"><div class="t-toko">TES PRINTER</div><div>Kertas ${l}mm</div></div><hr><div class="tr"><span>Rata kiri</span><span>Rata kanan</span></div><div class="t-it"><div>Contoh nama barang yang cukup panjang</div><div class="tr"><span>2 x 15.000</span><span>30.000</span></div></div><hr><div class="tr tb"><span>Total</span><span>Rp30.000</span></div><hr><div class="tc">Tulisan kiri dan kanan harus utuh.<br>${esc(fmtTglJam(new Date().toISOString()))}</div></div>`, null, 'tes-cetak.html');
};

App.receiptText = (t) => {
  const R = App.receiptData(t);
  const line = '━━━━━━━━━━━━━━━━━━';
  const out = [`*${R.toko.toUpperCase()}*`, `_${DB.settings.slogan}_`, line, `✅ *TRANSAKSI BERHASIL*`, `*${R.judul}*`, R.jenis ? R.jenis : null, `*${rp(R.amount)}*`];
  if (R.token) out.push('', '⚡ *TOKEN:*', '```' + fmtToken(R.token) + '```');
  out.push(line);
  R.rows.forEach(([k, v]) => out.push(`${k}: *${v}*`));
  if (R.items) { out.push(line); R.items.forEach((i) => out.push(i.harga !== null ? `• ${i.nama}\n   ${i.qty} × ${rp(i.harga)} = ${rp(i.qty * i.harga)}` : `• ${i.nama} (${i.qty})`)); }
  out.push(line);
  R.tot.forEach(([k, v, b]) => out.push(b ? `*${k}: ${v}*` : `${k}: ${v}`));
  if (R.ket) out.push(`Catatan: ${R.ket}`);
  out.push(line, App.footerStruk(t), R.alamat ? `📍 ${R.alamat}` : null);
  return out.filter((x) => x !== null).join('\n');
};

/* gambar struk (PNG) digambar langsung di canvas */
App.receiptPNG = (t) => new Promise((resolve) => {
  const R = App.receiptData(t);
  const W = 380, S = 2, P = 20;
  const lines = [];
  R.rows.forEach((r) => lines.push({ k: r[0], v: String(r[1]) }));
  if (R.items) R.items.forEach((i) => lines.push({ k: i.nama, v: i.harga !== null ? `${i.qty} × ${fmtNum(i.harga)} = ${fmtNum(i.qty * i.harga)}` : `${i.qty} pcs`, item: true }));
  R.tot.forEach((r) => lines.push({ k: r[0], v: String(r[1]), b: r[2] }));
  const H = 110 + 120 + (R.token ? 70 : 0) + lines.length * 30 + 90;
  const c = document.createElement('canvas');
  c.width = W * S; c.height = H * S;
  const g = c.getContext('2d');
  g.scale(S, S);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#1F3A5F'; g.fillRect(0, 0, W, 110);
  const img = new Image();
  img.onload = img.onerror = () => {
    try { g.fillStyle = '#fff'; g.fillRect(W / 2 - 25, 12, 50, 50); if (img.naturalWidth) { const s = img.naturalWidth * 0.6; g.drawImage(img, img.naturalWidth * 0.2, img.naturalHeight * 0.21, s, s, W / 2 - 25, 12, 50, 50); } } catch (e) {}
    g.textAlign = 'center';
    g.fillStyle = '#fff'; g.font = 'bold 15px Segoe UI, sans-serif'; g.fillText(R.toko.toUpperCase(), W / 2, 84);
    g.font = '11px Segoe UI, sans-serif'; g.fillText(R.alamat, W / 2, 100);
    let y = 140;
    g.fillStyle = '#1E8A4C'; g.beginPath(); g.arc(W / 2, y, 18, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 20px Segoe UI, sans-serif'; g.fillText('✓', W / 2, y + 7);
    y += 38; g.fillStyle = '#1E8A4C'; g.font = 'bold 14px Segoe UI, sans-serif'; g.fillText('TRANSAKSI BERHASIL', W / 2, y);
    y += 18; g.fillStyle = '#667'; g.font = '12px Segoe UI, sans-serif'; g.fillText(`${R.judul}${R.jenis ? ' · ' + R.jenis : ''}`.slice(0, 56), W / 2, y);
    y += 32; g.fillStyle = '#1F3A5F'; g.font = 'bold 26px Segoe UI, sans-serif'; g.fillText(rp(R.amount), W / 2, y);
    y += 14;
    if (R.token) {
      g.fillStyle = '#FFF6E0'; g.strokeStyle = '#E8B04B'; g.setLineDash([4, 3]);
      g.fillRect(P, y, W - 2 * P, 56); g.strokeRect(P, y, W - 2 * P, 56); g.setLineDash([]);
      g.fillStyle = '#8a6d1d'; g.font = '11px Segoe UI, sans-serif'; g.fillText('TOKEN / STROOM', W / 2, y + 18);
      g.fillStyle = '#1d2433'; g.font = 'bold 18px Consolas, monospace'; g.fillText(fmtToken(R.token), W / 2, y + 42);
      y += 70;
    }
    lines.forEach((l) => {
      y += 24;
      g.textAlign = 'left'; g.fillStyle = l.b ? '#1d2433' : '#667'; g.font = (l.b ? 'bold 14px' : '12.5px') + ' Segoe UI, sans-serif';
      g.fillText(l.k.slice(0, l.item ? 50 : 22), P, y);
      g.textAlign = 'right'; g.fillStyle = '#1d2433'; g.font = (l.b ? 'bold 14px' : '600 12.5px') + ' Segoe UI, sans-serif';
      g.fillText(l.v.slice(0, l.item ? 40 : 34), W - P, l.item ? y + 15 : y);
      if (l.item) y += 12;
      g.strokeStyle = '#e3e6ec'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(P, y + 8); g.lineTo(W - P, y + 8); g.stroke(); g.setLineDash([]);
    });
    y += 36; g.textAlign = 'center'; g.fillStyle = '#667'; g.font = '11px Segoe UI, sans-serif'; g.fillText(App.footerStruk(t), W / 2, y);
    y += 16; g.fillStyle = '#1F3A5F'; g.font = 'bold 12px Segoe UI, sans-serif'; g.fillText(DB.settings.slogan, W / 2, y);
    c.toBlob((b) => resolve(b), 'image/png');
  };
  img.src = App.logoOf(t.outletId);
});

App.defaultWA = (t) => {
  const plg = t.pelangganId ? DB.pelanggan.find((p) => p.id === t.pelangganId) : null;
  if (plg && plg.hp) return plg.hp;
  if (t.hpKonsumen) return t.hpKonsumen;
  if (['pulsa', 'paket', 'ewallet'].includes(t.menu) && t.tujuan && /^0?8/.test(t.tujuan.nomor || '')) return t.tujuan.nomor;
  return '';
};

App.showReceipt = (t) => {
  App.modal('Struk ' + (t.no || ''), `
    <div class="grid" style="grid-template-columns:minmax(0,1fr);gap:14px">
      ${App.receiptHTML(t)}
      <label class="f">Nomor WhatsApp konsumen<input id="wa-no" inputmode="tel" placeholder="08xxxxxxxxxx" value="${esc(App.defaultWA(t))}"></label>
    </div>`, {
    foot: `${App.tokenItem && App.tokenItem(t) && t.status !== 'batal' ? `<button class="btn c-amber" id="r-tok">⚡ ${(App.tokenItem(t).token || {}).sn ? 'Ubah' : 'Isi'} SN token</button>` : ''}<button class="btn" id="r-print">🖨️ ${App.ARTIFACT ? 'Unduh untuk cetak' : 'Cetak (USB)'}</button><button class="btn" id="r-png">⬇️ Unduh gambar</button><button class="btn" id="r-copy">📋 Salin teks</button>${App.ARTIFACT ? '' : '<button class="btn" id="r-share">📤 Bagikan gambar</button>'}<a class="btn wa" id="r-wa" target="_blank" rel="noopener" href="#">WhatsApp</a>`,
    onMount: (m, close) => {
      if ($('#r-tok', m)) $('#r-tok', m).onclick = () => { close(); App.isiTokenTrx(t); };
      $('#r-print', m).onclick = () => App.printHTML(App.strukThermal(t), null,`struk-${t.no}.html`);
      const wa = $('#r-wa', m), noIn = $('#wa-no', m);
      const updWa = () => { const no = waNo(noIn.value); wa.href = no ? `https://wa.me/${no}?text=${encodeURIComponent(App.receiptText(t))}` : '#'; wa.style.opacity = no ? 1 : 0.5; };
      noIn.addEventListener('input', updWa); updWa();
      wa.onclick = (e) => {
        if (!waNo(noIn.value)) { e.preventDefault(); return toast('Isi nomor WhatsApp konsumen dulu', 'bad'); }
        if (t.hpKonsumen !== noIn.value) { t.hpKonsumen = noIn.value; App.save(); }
      };
      $('#r-copy', m).onclick = async () => { try { await navigator.clipboard.writeText(App.receiptText(t)); toast('Teks struk disalin', 'good'); } catch (e) { toast('Tidak bisa menyalin di tampilan ini', 'bad'); } };
      $('#r-png', m).onclick = async () => { const b = await App.receiptPNG(t); App.download(`struk-${t.no}.png`, b); };
      if ($('#r-share', m)) $('#r-share', m).onclick = async () => {
        const b = await App.receiptPNG(t);
        const file = new File([b], `struk-${t.no}.png`, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], text: App.receiptText(t) }); } catch (e) {}
        } else {
          toast('Perangkat ini tidak mendukung berbagi gambar. Gambar diunduh; lampirkan manual di WhatsApp.');
          App.download(`struk-${t.no}.png`, b);
        }
      };
    },
  });
};
