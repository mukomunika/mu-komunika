/* Ruang AI — tiap pengguna punya riwayat chat sendiri.
   Tanpa API key: asisten data lokal (aturan). Dengan API key (diisi owner di Pengaturan): Claude via Messages API.
   Catatan: di versi cloud, panggilan API dipindah ke server agar key tidak tersimpan di browser. */
'use strict';
(() => {
  const SOP = {
    transfer: 'SOP Transfer: 1) Tanya bank & no rekening tujuan, cek nama penerima di aplikasi bank. 2) Terima uang (nominal + admin). 3) Transfer dari rekening toko. 4) Simpan di menu Kasir → Transfer Bank, pilih rekening keluar yang dipakai. 5) Kirim struk ke WhatsApp konsumen.',
    tarik: 'SOP Tarik Tunai: 1) Konsumen transfer / gesek ke rekening atau EDC toko. 2) Pastikan dana SUDAH MASUK (cek mutasi), jangan percaya bukti screenshot saja. 3) Beri uang tunai sebesar nominal, terima admin tunai. 4) Catat di Kasir → Tarik Tunai, pilih kanal masuk yang benar.',
    token: 'SOP Token PLN: 1) Minta no meter / ID pelanggan, cek nama pelanggan. 2) Pilih nominal token. 3) Proses di server (manual di aplikasi server atau tombol Proses bila mode terhubung). 4) Isi 20 digit token, simpan, kirim struk token ke WhatsApp.',
    kas: 'SOP Kas: buka kas saat toko buka (isi saldo awal tiap kanal), catat setiap pengeluaran, tutup kas sebelum pulang dengan menghitung uang fisik & cek saldo semua rekening/aplikasi. Selisih wajib diberi keterangan.',
  };

  App.views.ai = (el) => {
    const u = App.user();
    const chats = (DB.aiChats[u.id] = DB.aiChats[u.id] || []);
    const online = App.cloud && App.cloud.kind === 'artifact' ? true : App.cloud && App.cloud.on ? !!DB.settings.aiCloud : !!DB.settings.apiKey;
    el.innerHTML = `<div class="card"><div class="card-head"><h2>🤖 Ruang AI · ${esc(u.nama)}</h2><div class="row"><span class="badge ${online ? 'good' : ''}">${online ? 'Terhubung ke Claude' : 'Asisten data lokal'}</span><button class="btn sm" id="ai-clear">Hapus riwayat</button></div></div>
      <p class="small muted" style="margin-top:-6px">Ruang ini pribadi — riwayat chat hanya terlihat oleh Anda. AI hanya membaca data sesuai hak akses Anda dan tidak bisa mengubah transaksi.</p>
      <div class="chat"><div class="chat-log" id="ai-log"></div>
      <div class="chips" style="padding:8px 0">${suggestions(u).map((s) => `<span class="chip" data-s="${esc(s)}">${esc(s)}</span>`).join('')}</div>
      <div class="chat-in"><textarea id="ai-in" placeholder="Tulis pertanyaan… (Enter untuk kirim)"></textarea><button class="btn primary" id="ai-send">Kirim</button></div></div></div>`;
    const log = $('#ai-log', el);
    const draw = () => { log.innerHTML = chats.length ? chats.map((m) => `<div class="msg ${m.role === 'user' ? 'u' : 'a'}">${esc(m.content)}</div>`).join('') : `<div class="msg a">Halo ${esc(u.nama)}! Saya asisten MU Komunika. Tanyakan laba, stok, saldo, tarif admin, absensi, gaji, atau cara melayani transaksi.</div>`; log.scrollTop = log.scrollHeight; };
    draw();
    const send = async (text) => {
      text = (text || '').trim();
      if (!text) return;
      chats.push({ role: 'user', content: text, t: new Date().toISOString() });
      $('#ai-in', el).value = '';
      draw();
      const thinking = document.createElement('div'); thinking.className = 'msg a'; thinking.textContent = '…'; log.appendChild(thinking); log.scrollTop = log.scrollHeight;
      let ans;
      try { ans = online ? await askClaude(u, chats) : localAnswer(u, text); }
      catch (e) { ans = 'Gagal menghubungi AI: ' + e.message + '\n\n' + localAnswer(u, text); }
      chats.push({ role: 'assistant', content: ans, t: new Date().toISOString() });
      if (chats.length > 200) chats.splice(0, chats.length - 200);
      App.save(); draw();
    };
    $('#ai-send', el).onclick = () => send($('#ai-in', el).value);
    $('#ai-in', el).onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e.target.value); } };
    $$('[data-s]', el).forEach((c) => (c.onclick = () => send(c.dataset.s)));
    $('#ai-clear', el).onclick = async () => { if (await App.ask('Hapus semua riwayat chat Anda?', { ok: 'Hapus', danger: true })) { DB.aiChats[u.id] = []; App.save(); App.views.ai(el); } };
  };

  const suggestions = (u) => (App.can('laporan') ? ['Laba hari ini per kategori', 'Laba bulan ini', 'Barang yang perlu restock', 'Saldo semua kanal', 'Siapa yang belum absen?', 'Selisih kas terakhir'] : ['Tarif admin transfer 1.500.000', 'Cara tarik tunai', 'Stok rokok', 'Gaji saya bulan ini', 'Transaksi saya hari ini']);

  /* ---------- asisten lokal ---------- */
  function localAnswer(u, q) {
    const s = q.toLowerCase();
    const canLap = App.can('laporan');
    const outlet = u.role === 'owner' ? App.outletId() : u.outletId;
    const nominal = num((s.match(/[\d.,]{4,}/) || [''])[0]) || (s.match(/(\d+(?:[.,]\d+)?)\s*(jt|juta)/) ? Math.round(parseFloat(s.match(/(\d+(?:[.,]\d+)?)\s*(jt|juta)/)[1].replace(',', '.')) * 1e6) : 0) || (s.match(/(\d+)\s*(rb|ribu)/) ? +s.match(/(\d+)\s*(rb|ribu)/)[1] * 1000 : 0);
    if (/tarif|biaya admin|admin (transfer|tarik|setor)/.test(s) && nominal) return `Tarif admin untuk ${rp(nominal)}: ${rp(App.adminFee(nominal))} (sesuai tabel). Kasir tetap bisa pilih tarif lain atau isi custom.`;
    if (/tarif|biaya admin/.test(s)) return 'Tabel tarif admin:\n' + DB.tarif.rows.map((r) => `${fmtNum(r.min)} – ${fmtNum(r.max)}: ${fmtNum(r.fee)}`).join('\n') + `\nDi atas ${fmtNum(DB.tarif.rows.at(-1).max)}: +${fmtNum(DB.tarif.stepFee)} per ${fmtNum(DB.tarif.stepNominal)}.`;
    if (/cara|sop|bagaimana|gimana/.test(s)) { for (const k of Object.keys(SOP)) if (s.includes(k) || (k === 'tarik' && s.includes('tunai'))) return SOP[k]; return Object.values(SOP).join('\n\n'); }
    const period = /kemarin/.test(s) ? [addDays(dstr(), -1), addDays(dstr(), -1), 'kemarin'] : /bulan lalu/.test(s) ? (() => { const d = new Date(dstr().slice(0, 7) + '-01T12:00'); d.setDate(0); const e = dstr(d); return [e.slice(0, 7) + '-01', e, 'bulan lalu']; })() : /bulan/.test(s) ? [dstr().slice(0, 7) + '-01', dstr(), 'bulan ini'] : /minggu|7 hari/.test(s) ? [addDays(dstr(), -6), dstr(), '7 hari terakhir'] : [dstr(), dstr(), 'hari ini'];
    if (/transaksi saya/.test(s) || (!canLap && /transaksi|penjualan/.test(s))) { const R = App.report({ d1: period[0], d2: period[1], outlet: u.outletId, kasir: u.id }); return `Transaksi Anda ${period[2]}: ${R.trx.length} transaksi, nilai ${rp(sum(R.lines, (l) => l.omzet))}.`; }
    if (/laba|untung|omzet|omset|penjualan|pendapatan|cuan/.test(s)) {
      if (!canLap) return 'Maaf, data laba hanya bisa dilihat owner/admin.';
      const R = App.report({ d1: period[0], d2: period[1], outlet });
      const lines = KATEGORI.map((k) => { const ls = R.lines.filter((l) => l.kat === k.id); return ls.length ? `• ${k.nama}: ${rp(sum(ls, (l) => l.laba))} (${ls.length} trx)` : null; }).filter(Boolean);
      return `Laba ${period[2]} · ${App.outletName(outlet)}:\n${lines.join('\n') || 'Belum ada transaksi.'}\nTotal laba kotor: ${rp(sum(R.lines, (l) => l.laba))} dari ${R.trx.length} transaksi (nilai ${rp(sum(R.lines, (l) => l.omzet))}).`;
    }
    if (/stok|restock|habis|belanja/.test(s)) {
      const outs = App.outletsOf(outlet);
      const katF = KATEGORI.find((k) => s.includes(k.nama.toLowerCase()) || s.includes(k.id));
      if (katF && !/restock|habis/.test(s)) return `Stok ${katF.nama}:\n` + DB.barang.filter((b) => b.kat === katF.id && App.diOutlets(b, outs)).map((b) => `• ${b.nama}: ${outs.map((o) => `${o.nama.replace('MU Komunika ', '')} ${b.stok[o.id] || 0}`).join(', ')} — jual ${rp(b.hargaJual)}`).join('\n');
      const low = []; DB.barang.forEach((b) => outs.forEach((o) => { if (App.diOutlet(b, o.id) && (b.stok[o.id] || 0) <= b.min) low.push(`• ${b.nama} (${o.nama.replace('MU Komunika ', '')}): sisa ${b.stok[o.id] || 0}, min ${b.min}`); }));
      return low.length ? `Perlu restock (${low.length}):\n${low.slice(0, 40).join('\n')}` : 'Semua stok di atas batas minimum.';
    }
    if (/saldo/.test(s)) {
      if (!App.can('dashboard')) return 'Saldo kanal bisa dilihat di menu Kas & Shift.';
      const outs = App.outletsOf(outlet);
      return outs.map((o) => { const { saldo } = App.saldoNow(o.id); return `${o.nama}:\n` + App.kanalAktif().filter((k) => saldo[k.id]).map((k) => `• ${k.nama}: ${rp(saldo[k.id])}`).join('\n'); }).join('\n\n');
    }
    if (/absen|hadir|telat/.test(s)) {
      if (!App.can('absensi.kelola') && u.role !== 'owner') { const r = DB.absensi.find((a) => a.userId === u.id && a.tanggal === dstr()); return r ? `Anda tercatat ${r.status} hari ini${r.masuk ? ' jam ' + tstr(new Date(r.masuk)) : ''}.` : 'Anda belum absen hari ini.'; }
      const ks = DB.users.filter((x) => x.role !== 'owner' && x.aktif && App.inOutlet(x.outletId));
      const belum = ks.filter((x) => !DB.absensi.some((a) => a.userId === x.id && a.tanggal === dstr()));
      const telat = DB.absensi.filter((a) => a.tanggal === dstr() && a.status === 'telat');
      return `Hari ini: ${ks.length - belum.length}/${ks.length} sudah absen.${belum.length ? '\nBelum absen: ' + belum.map((x) => x.nama).join(', ') : ''}${telat.length ? '\nTelat: ' + telat.map((a) => App.userName(a.userId)).join(', ') : ''}`;
    }
    if (/gaji/.test(s)) {
      const ym = dstr().slice(0, 7);
      if (u.role !== 'owner') { const g = App.hitungGaji(u, ym, dstr()); return `Gaji Anda bulan ini sampai hari ini: ${g.hadir} hari × ${rp(u.gajiHarian + u.makanHarian)} = ${rp(g.totGaji + g.totMakan)}${g.totKasbon ? `, kasbon -${rp(g.totKasbon)}` : ''}${g.totKurang ? `, kekurangan kas -${rp(g.totKurang)}` : ''}. Total: ${rp(g.total)}.`; }
      const G = DB.users.filter((x) => x.role !== 'owner' && x.aktif).map((x) => App.hitungGaji(x, ym, dstr()));
      return `Gaji berjalan bulan ini:\n${G.map((g) => `• ${g.u.nama}: ${g.hadir} hari → ${rp(g.total)}`).join('\n')}\nTotal: ${rp(sum(G, (g) => g.total))}`;
    }
    if (/selisih/.test(s)) {
      if (!App.can('dashboard')) return 'Info selisih kas ada di menu Kas & Shift.';
      const list = DB.shifts.filter((x) => x.status === 'closed' && x.selisih && App.inOutlet(x.outletId)).sort((a, b) => b.tutup.localeCompare(a.tutup)).slice(0, 8);
      return list.length ? 'Selisih kas terakhir:\n' + list.map((x) => `• ${fmtTgl(x.buka)} ${App.outletName(x.outletId).replace('MU Komunika ', '')} (${App.userName(x.kasirId)}): ${rp(x.selisih)} — ${x.ket || '-'}`).join('\n') : 'Tidak ada selisih kas.';
    }
    return 'Saya bisa bantu: laba/omzet (hari ini, kemarin, bulan ini), stok & restock, saldo kanal, absensi, gaji, selisih kas, tarif admin, dan SOP transaksi.' + (App.user().role === 'owner' ? '\nUntuk pertanyaan bebas & analisis, pasang API key Claude di Pengaturan → Ruang AI.' : '');
  }

  /* ---------- konteks data sesuai hak akses ---------- */
  function context(u) {
    const outlet = u.role === 'owner' ? App.outletId() : u.outletId;
    const today = dstr();
    const ctx = { tanggal: today, pengguna: { nama: u.nama, peran: ROLE_NAMA[u.role], outlet: App.outletName(u.outletId) }, kategori: KATEGORI.map((k) => k.nama), tarifAdmin: DB.tarif, sop: SOP };
    const outs = App.outletsOf(outlet);
    ctx.stok = DB.barang.filter((b) => App.diOutlets(b, outs)).map((b) => ({ nama: b.nama, kategori: katNama(b.kat), hargaJual: App.hargaAktif(b, (outs.find((o) => App.diOutlet(b, o.id)) || outs[0]).id).jual, min: b.min, stok: Object.fromEntries(outs.map((o) => [o.nama, b.stok[o.id] || 0])) }));
    ctx.produkSP = DB.produkSP.filter((p) => p.aktif !== false).map((p) => ({ nama: p.nama, jenis: p.jenis, hargaJual: p.jual }));
    if (App.can('laporan')) {
      const d1 = addDays(today, -59);
      const R = App.report({ d1, d2: today, outlet });
      const harian = {};
      R.lines.forEach((l) => { const k = dstr(new Date(l.t.waktu)) + '|' + App.outletName(l.t.outletId); const h = (harian[k] = harian[k] || { trx: new Set(), laba: {}, omzet: 0 }); h.trx.add(l.t.id); h.laba[katNama(l.kat)] = (h.laba[katNama(l.kat)] || 0) + l.laba; h.omzet += l.omzet; });
      ctx.labaHarian60Hari = Object.entries(harian).map(([k, v]) => ({ tanggal: k.split('|')[0], outlet: k.split('|')[1], transaksi: v.trx.size, nilaiTransaksi: v.omzet, labaPerKategori: v.laba }));
      ctx.perKasir = Object.entries(groupBy(R.lines, (l) => l.t.kasirId)).map(([k, ls]) => ({ kasir: App.userName(k), transaksi: new Set(ls.map((l) => l.t.id)).size, laba: sum(ls, (l) => l.laba) }));
      ctx.saldo = Object.fromEntries(outs.map((o) => { const { saldo } = App.saldoNow(o.id); return [o.nama, Object.fromEntries(App.kanalAktif().filter((k) => saldo[k.id]).map((k) => [k.nama, saldo[k.id]]))]; }));
      ctx.selisihKas = DB.shifts.filter((s) => s.status === 'closed' && s.selisih && App.inOutlet(s.outletId)).slice(-20).map((s) => ({ tanggal: dstr(new Date(s.buka)), outlet: App.outletName(s.outletId), kasir: App.userName(s.kasirId), selisih: s.selisih, ket: s.ket, status: s.approval }));
      ctx.pengeluaran = R.peng.map((p) => ({ tanggal: dstr(new Date(p.waktu)), outlet: App.outletName(p.outletId), kategori: p.kategori, nominal: p.nominal }));
      ctx.absensiHariIni = DB.users.filter((x) => x.role !== 'owner' && App.inOutlet(x.outletId)).map((x) => { const r = DB.absensi.find((a) => a.userId === x.id && a.tanggal === today); return { nama: x.nama, status: r ? r.status : 'belum absen', masuk: r && r.masuk ? tstr(new Date(r.masuk)) : null }; });
    } else {
      const R = App.report({ d1: today, d2: today, outlet: u.outletId, kasir: u.id });
      ctx.transaksiSayaHariIni = R.trx.length;
    }
    if (u.role === 'owner') ctx.gajiBulanIni = DB.users.filter((x) => x.role !== 'owner').map((x) => { const g = App.hitungGaji(x, today.slice(0, 7), today); return { nama: x.nama, hadir: g.hadir, total: g.total }; });
    else { const g = App.hitungGaji(u, today.slice(0, 7), today); ctx.gajiSaya = { hadir: g.hadir, total: g.total, kasbon: g.totKasbon, kurangKas: g.totKurang }; }
    return ctx;
  }

  async function askClaude(u, chats) {
    const system = `Anda adalah asisten AI internal toko konter & agen BRILink "MU Komunika" (2 outlet: Cipondoh dan Cipacing). Jawab dalam Bahasa Indonesia yang singkat, jelas, dan praktis. Gunakan angka Rupiah dengan format Rp1.234.567.
Anda sedang berbicara dengan ${u.nama} (${ROLE_NAMA[u.role]}). Jawab hanya berdasarkan data di bawah; jika data tidak tersedia atau di luar hak akses pengguna, katakan terus terang. Anda tidak bisa mengubah data atau transaksi.
DATA TOKO (JSON):
${JSON.stringify(context(u))}`;
    const messages = chats.slice(-20).map((m) => ({ role: m.role, content: m.content }));
    if (App.cloud && App.cloud.on) {
      const r = await App.cloud.ai({ system, messages, model: DB.settings.aiModel || 'claude-opus-5-5' });
      return r.text;
    }
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': DB.settings.apiKey,
        'anthropic-version': '2026-10-21',
        'anthropic-beta': 'server-side-fallback-2026-07-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({ model: DB.settings.aiModel || 'claude-opus-5-5', max_tokens: 16000, output_config: { effort: 'medium' }, fallbacks: 'default', system, messages }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error((data.error && data.error.message) || 'HTTP ' + res.status);
    if (data.stop_reason === 'refusal') return 'Maaf, permintaan ini tidak bisa diproses oleh AI.';
    return (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim() || '(tidak ada jawaban)';
  }
})();
