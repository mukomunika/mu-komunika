/* Pelacakan Resi Marketplace (J&T Express & Shopee Express / SPX)
   Alur: Scan Siap Kirim → "Siap Di-Pick Up" → (kurir scan / pelacakan otomatis) "Dalam Perjalanan"
         → "Diterima Pembeli" | "Proses Retur" → Scan Retur → "Retur Diterima Toko".
   Paket yang macet, tidak di-pick up, atau retur yang tidak pernah kembali ke toko masuk tab "Perlu Dicek".
   Data tersimpan di DB.resi (ikut sinkron cloud → bisa dibuka dari perangkat lain). */
'use strict';
(() => {
  /* ---------- konstanta ---------- */
  const KURIR = {
    jnt: { nama: 'J&T Express', short: 'J&T', warna: '#D7262E', api: 'jnt' },
    spx: { nama: 'Shopee Express', short: 'SPX', warna: '#EE4D2D', api: 'spx' },
    lain: { nama: 'Ekspedisi lain', short: 'Lain', warna: '#64748B', api: '' },
  };
  const MP = { shopee: 'Shopee', tiktok: 'TikTok Shop', tokopedia: 'Tokopedia', lazada: 'Lazada', lain: 'Lainnya' };
  const STATUS = {
    siap: { nama: 'Siap Di-Pick Up', ic: 'box', tone: 'siap' },
    jalan: { nama: 'Dalam Perjalanan', ic: 'truck', tone: 'jalan' },
    terkirim: { nama: 'Diterima Pembeli', ic: 'check', tone: 'ok' },
    retur: { nama: 'Proses Retur', ic: 'undo', tone: 'retur' },
    returOk: { nama: 'Retur Diterima Toko', ic: 'shield', tone: 'returok' },
    hilang: { nama: 'Hilang / Klaim', ic: 'info', tone: 'bad' },
  };
  const AKTIF = ['siap', 'jalan', 'retur']; /* status yang masih dilacak otomatis */
  const DEF = { provider: 'binderbyte', mode: 'direct', key: '', proxyUrl: '', interval: 60, macetHari: 4, pickupHari: 2, returHari: 7, kurirDefault: 'auto', mpDefault: 'shopee' };

  const cfg = () => ({ ...DEF, ...((DB.settings || {}).resiApi || {}) });
  const list = () => (Array.isArray(DB.resi) ? DB.resi : (DB.resi = []));
  const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const cari = (no) => list().find((r) => r.no === no);
  const me = () => (App.user() || {}).id;
  const nowIso = () => new Date().toISOString();
  const umurHari = (iso) => (iso ? (Date.now() - new Date(iso).getTime()) / 86400000 : 0);
  const boleh = () => App.can('stok.kelola') || (App.user() || {}).role === 'owner' || (App.user() || {}).role === 'admin';

  /* deteksi ekspedisi dari pola nomor resi */
  const tebakKurir = (no) => {
    if (/^SPX/.test(no) || /^ID\d{10,}[A-Z]?$/.test(no)) return 'spx';
    if (/^J[A-Z]\d{8,}$/.test(no) || /^(JP|JX|JO|JD|JB|JT|JZ)/.test(no)) return 'jnt';
    if (/^\d{12}$/.test(no)) return 'jnt';
    return null;
  };
  /* pisahkan teks berisi banyak resi (baris / spasi / koma / titik koma) */
  const pecah = (txt) => [...new Set(String(txt || '').split(/[\s,;|]+/).map(norm).filter((x) => x.length >= 8))];

  const addLog = (r, aksi) => { r.log = r.log || []; r.log.unshift({ t: nowIso(), aksi, u: me() }); if (r.log.length > 30) r.log.length = 30; };
  const setStatus = (r, st, aksi) => {
    if (r.status === st) return false;
    r.status = st;
    const t = nowIso();
    if (st === 'jalan' && !r.jalanAt) r.jalanAt = t;
    if (st === 'terkirim') r.terkirimAt = r.terkirimAt || t;
    if (st === 'retur') r.returAt = r.returAt || t;
    if (st === 'returOk') r.returOkAt = r.returOkAt || t;
    addLog(r, aksi || 'Status → ' + STATUS[st].nama);
    return true;
  };

  /* ---------- peringatan (paket perlu dicek) ---------- */
  const alertOf = (r) => {
    const c = cfg();
    if (r.status === 'hilang') return 'Ditandai hilang / klaim';
    if (r.tanpaKirim) return 'Retur masuk tanpa data kirim';
    if (r.status === 'siap' && umurHari(r.waktu) >= c.pickupHari) return `Belum di-pick up ${Math.floor(umurHari(r.waktu))} hari`;
    if (r.status === 'jalan') {
      const last = (r.cek && r.cek.lastAt) || r.jalanAt || r.waktu;
      if (umurHari(last) >= c.macetHari) return `Tidak ada pergerakan ${Math.floor(umurHari(last))} hari`;
      if (/hilang|lost|rusak|damage|gagal kirim|failed/i.test((r.cek && r.cek.desc) || '')) return 'Ekspedisi melaporkan masalah';
    }
    if (r.status === 'retur') {
      if (r.cek && r.cek.returSampai) return 'Ekspedisi: retur sudah sampai, tapi BELUM discan di toko';
      if (umurHari(r.returAt) >= c.returHari) return `Retur belum kembali ${Math.floor(umurHari(r.returAt))} hari`;
    }
    return '';
  };

  /* ---------- notifikasi: suara + getar + panel ---------- */
  let actx = null;
  const nada = (pola) => {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      let t = actx.currentTime;
      pola.forEach(([f, d, type = 'sine', gap = 0.05]) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = type; o.frequency.value = f; o.connect(g); g.connect(actx.destination);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.start(t); o.stop(t + d + 0.02); t += d + gap;
      });
    } catch (e) { /* audio tidak tersedia */ }
  };
  const getar = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  const BUNYI = {
    ok: () => { nada([[880, 0.09], [1320, 0.14]]); getar(60); },
    retur: () => { nada([[660, 0.1], [990, 0.1], [1320, 0.16]]); getar([50, 40, 50]); },
    dobel: () => { nada([[220, 0.16, 'square'], [180, 0.16, 'square'], [220, 0.28, 'square']]); getar([200, 80, 200, 80, 300]); },
    warn: () => { nada([[520, 0.14, 'triangle'], [390, 0.22, 'triangle']]); getar([120, 60, 120]); },
    gagal: () => { nada([[160, 0.35, 'sawtooth']]); getar(400); },
  };
  /* kartu notifikasi melayang (beda warna & ikon untuk tiap jenis) */
  const notif = (jenis, judul, isi) => {
    BUNYI[jenis] && BUNYI[jenis]();
    const root = $('#toast-root'); if (!root) return;
    const el = document.createElement('div');
    el.className = 'rs-notif rs-n-' + jenis;
    const ic = { ok: '✓', retur: '↩', dobel: '!!', warn: '?', gagal: '✕' }[jenis] || '•';
    el.innerHTML = `<span class="rs-n-ic">${ic}</span><div><b>${esc(judul)}</b><span>${esc(isi || '')}</span></div>`;
    root.appendChild(el);
    const lama = $$('.rs-notif', root);
    while (lama.length > 3) root.removeChild(lama.shift());
    setTimeout(() => el.classList.add('out'), jenis === 'dobel' ? 4600 : 2800);
    setTimeout(() => el.remove(), jenis === 'dobel' ? 5000 : 3200);
  };

  /* ---------- API pelacakan ---------- */
  /* ubah jawaban penyedia (format Binderbyte) menjadi ringkasan seragam */
  const olahJawaban = (j) => {
    const d = (j && j.data) || {};
    const s = d.summary || {};
    const hist = (d.history || []).map((h) => ({ date: h.date || '', desc: h.desc || h.description || '', loc: h.location || '' })).filter((h) => h.desc);
    hist.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const last = hist[0] || null;
    const teks = [s.status || '', last ? last.desc : ''].join(' ').toLowerCase();
    const semua = hist.map((h) => h.desc.toLowerCase()).join(' | ');
    let st = null;
    if (/retur|return|dikembalikan|kembali ke pengirim/.test(teks) || /retur|return to sender|dikembalikan ke pengirim/.test(semua)) st = 'retur';
    else if (/delivered|terkirim|diterima oleh|diterima \(|telah diterima|sudah diterima|paket diterima|received by/.test(teks)) st = 'terkirim';
    else if (hist.length) {
      const prePickup = hist.every((h) => /manifest|order (dibuat|created)|pesanan dibuat|menunggu (pick ?up|penjemputan)|data (diterima|dikirim) ke|shipment info|label/i.test(h.desc));
      st = prePickup ? 'siap' : 'jalan';
    }
    const returSampai = st === 'retur' && /(retur|return).*(diterima|delivered|sampai|selesai)|(diterima|delivered).*(pengirim|sender|shipper)/.test(teks);
    return {
      st, returSampai,
      desc: last ? last.desc : s.status || '',
      lastAt: last && last.date ? new Date(String(last.date).replace(' ', 'T')).toISOString() : null,
      lokasi: last ? last.loc : '',
      penerima: (d.detail && d.detail.receiver) || '',
      tujuan: (d.detail && d.detail.destination) || '',
      layanan: s.service || '',
      history: hist.slice(0, 40),
    };
  };

  const panggilApi = async (r) => {
    const c = cfg();
    const k = KURIR[r.kurir] || KURIR.lain;
    if (!k.api) throw new Error('Ekspedisi tidak didukung pelacakan otomatis');
    if (c.mode === 'proxy') {
      if (App.cloud && App.cloud.sb) {
        const { data, error } = await App.cloud.sb.functions.invoke('resi-track', { body: { courier: k.api, awb: r.no } });
        if (error) throw new Error(error.message || 'Proxy gagal');
        if (data && data.error) throw new Error(data.error);
        return data;
      }
      if (!c.proxyUrl) throw new Error('URL proxy belum diisi');
      const res = await fetch(`${c.proxyUrl}${c.proxyUrl.includes('?') ? '&' : '?'}courier=${k.api}&awb=${encodeURIComponent(r.no)}`);
      return res.json();
    }
    if (!c.key) throw new Error('API key pelacakan belum diisi (Pengaturan Resi)');
    const res = await fetch(`https://api.binderbyte.com/v1/track?api_key=${encodeURIComponent(c.key)}&courier=${k.api}&awb=${encodeURIComponent(r.no)}`);
    return res.json();
  };

  /* lacak satu resi; kembalikan pesan perubahan bila ada */
  const lacak = async (r) => {
    const j = await panggilApi(r);
    if (!j || (j.status && Number(j.status) !== 200)) {
      r.cek = { ...(r.cek || {}), at: nowIso(), err: (j && j.message) || 'Resi belum ditemukan di ekspedisi' };
      return null;
    }
    const h = olahJawaban(j);
    const lama = r.status;
    r.cek = { at: nowIso(), err: '', desc: h.desc, lastAt: h.lastAt, lokasi: h.lokasi, penerima: h.penerima, tujuan: h.tujuan, layanan: h.layanan, returSampai: h.returSampai, history: h.history };
    if (h.st && r.status !== 'returOk' && r.status !== 'hilang') {
      const urut = ['siap', 'jalan', 'terkirim', 'retur'];
      /* status hanya maju (kecuali retur yang selalu menang) */
      if (h.st === 'retur' || urut.indexOf(h.st) > urut.indexOf(r.status)) setStatus(r, h.st, 'Pelacakan: ' + STATUS[h.st].nama);
    }
    return lama !== r.status ? r.status : null;
  };

  /* lacak banyak resi sekaligus (3 paralel) */
  let berjalan = false;
  App.resiLacakBanyak = async (arr, { diam = false, onProgress } = {}) => {
    if (berjalan) { if (!diam) toast('Pelacakan sedang berjalan…'); return; }
    berjalan = true;
    let i = 0, n = 0, gagal = 0, err = '';
    const ubah = { terkirim: 0, jalan: 0, retur: 0 };
    const kerja = async () => {
      while (i < arr.length) {
        const r = arr[i++];
        try { const s = await lacak(r); if (s) { n++; if (ubah[s] !== undefined) ubah[s]++; } }
        catch (e) { gagal++; err = e.message; if (/api key|proxy|belum diisi/i.test(err)) { i = arr.length; } }
        onProgress && onProgress(i, arr.length);
      }
    };
    try { await Promise.all([kerja(), kerja(), kerja()]); }
    finally { berjalan = false; }
    App.save();
    if (!diam || n) {
      if (gagal && gagal === arr.length) notif('gagal', 'Pelacakan gagal', err);
      else notif(n ? 'ok' : 'warn', `Pelacakan selesai: ${arr.length} resi`, n ? `${ubah.jalan} dalam perjalanan · ${ubah.terkirim} diterima · ${ubah.retur} retur` : 'Belum ada perubahan status' + (gagal ? ` · ${gagal} gagal` : ''));
    }
    return { n, gagal };
  };

  /* pelacakan otomatis berkala (resi aktif yang sudah lewat interval). Waktu cek tersimpan per resi
     & ikut sinkron, sehingga beberapa perangkat yang terbuka tidak melacak resi yang sama berulang. */
  const autoLacak = async () => {
    if (!App.user() || !DB || document.hidden) return;
    const c = cfg();
    if (c.mode !== 'proxy' && !c.key) return;
    const batas = Date.now() - c.interval * 60000;
    const due = list().filter((r) => AKTIF.includes(r.status) && KURIR[r.kurir] && KURIR[r.kurir].api && (!r.cek || !r.cek.at || new Date(r.cek.at).getTime() < batas)).slice(0, 60);
    if (!due.length) return;
    const h = await App.resiLacakBanyak(due, { diam: true });
    if (h && h.n && ['resi'].includes(App.route()) && !$('.modal-bg')) App.render();
  };
  setInterval(autoLacak, 5 * 60000);
  setTimeout(autoLacak, 20000);

  /* ---------- proses scan ---------- */
  const outletScan = () => { const o = App.outletId(); return o && o !== 'all' ? o : App.ss.get('mu_resi_outlet') || (App.outletsOf('all')[0] || {}).id; };

  /* hasil: { jenis: ok|dobel|retur|warn|gagal, judul, isi, r } */
  const scanKirim = (raw, { kurir, mp, outletId }) => {
    const no = norm(raw);
    if (no.length < 8) return { jenis: 'gagal', judul: 'Nomor resi tidak valid', isi: raw };
    const ada = cari(no);
    if (ada) {
      ada.dobel = (ada.dobel || 0) + 1; addLog(ada, 'Scan ganda (siap kirim)'); App.save();
      return { jenis: 'dobel', judul: 'PAKET DOUBLE!', isi: `${no} sudah discan ${fmtTglJam(ada.waktu)} oleh ${App.userName(ada.userId)} · ${STATUS[ada.status].nama}`, r: ada };
    }
    const k = kurir === 'auto' ? tebakKurir(no) || 'lain' : kurir;
    const r = { id: uid(), no, kurir: k, mp, outletId, status: 'siap', waktu: nowIso(), userId: me(), log: [] };
    addLog(r, 'Scan siap kirim');
    list().unshift(r); App.save();
    return { jenis: 'ok', judul: 'Scan berhasil · Siap Di-Pick Up', isi: `${no} · ${KURIR[k].nama}`, r };
  };
  const scanRetur = (raw, { outletId, kurir }) => {
    const no = norm(raw);
    if (no.length < 8) return { jenis: 'gagal', judul: 'Nomor resi tidak valid', isi: raw };
    const ada = cari(no);
    if (ada && ada.status === 'returOk') {
      ada.dobel = (ada.dobel || 0) + 1; addLog(ada, 'Scan retur ganda'); App.save();
      return { jenis: 'dobel', judul: 'RETUR DOUBLE!', isi: `${no} sudah discan retur ${fmtTglJam(ada.returOkAt)} oleh ${App.userName(ada.returBy)}`, r: ada };
    }
    if (ada) {
      const sebelum = ada.status;
      setStatus(ada, 'returOk', 'Scan retur diterima toko'); ada.returBy = me();
      App.save();
      const catatan = sebelum === 'terkirim' ? ' (sebelumnya tercatat DITERIMA pembeli)' : sebelum === 'siap' ? ' (belum sempat di-pick up)' : '';
      return { jenis: 'retur', judul: 'Retur berhasil diterima', isi: `${no} kembali ke toko${catatan}`, r: ada };
    }
    const k = kurir === 'auto' ? tebakKurir(no) || 'lain' : kurir;
    const r = { id: uid(), no, kurir: k, mp: cfg().mpDefault, outletId, status: 'returOk', waktu: nowIso(), userId: me(), returOkAt: nowIso(), returBy: me(), tanpaKirim: true, log: [] };
    addLog(r, 'Scan retur (tidak ada data kirim)');
    list().unshift(r); App.save();
    return { jenis: 'warn', judul: 'Retur tercatat — resi tidak ada di data kirim', isi: `${no} · cek manual asal paket ini`, r };
  };

  /* ---------- kamera (BarcodeDetector bawaan, cadangan html5-qrcode) ---------- */
  const loadScript = (src) => new Promise((res, rej) => { if ([...document.scripts].some((s) => s.src === src)) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Gagal memuat pemindai')); document.head.appendChild(s); });
  const Kamera = { stop: () => {} };
  const bukaKamera = async (box, onCode) => {
    Kamera.stop();
    box.innerHTML = '<div class="rs-cam-msg">Membuka kamera…</div>';
    const id = 'rs-cam-' + uid();
    try {
      if ('BarcodeDetector' in window) {
        const fmt = await window.BarcodeDetector.getSupportedFormats();
        const det = new window.BarcodeDetector({ formats: fmt.filter((f) => ['code_128', 'code_39', 'code_93', 'qr_code', 'ean_13', 'itf', 'codabar', 'data_matrix', 'pdf417'].includes(f)) });
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
        box.innerHTML = `<video id="${id}" playsinline muted></video><div class="rs-cam-line"></div>`;
        const v = $('#' + id); v.srcObject = stream; await v.play();
        let hidup = true;
        const loop = async () => {
          if (!hidup) return;
          try { const hs = await det.detect(v); if (hs[0]) onCode(hs[0].rawValue); } catch (e) {}
          setTimeout(loop, 180);
        };
        loop();
        Kamera.stop = () => { hidup = false; stream.getTracks().forEach((t) => t.stop()); box.innerHTML = ''; Kamera.stop = () => {}; };
        return;
      }
      await loadScript('https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js');
      box.innerHTML = `<div id="${id}"></div>`;
      const q = new window.Html5Qrcode(id);
      await q.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 280, height: 120 } }, (t) => onCode(t), () => {});
      Kamera.stop = () => { q.stop().catch(() => {}).finally(() => { box.innerHTML = ''; }); Kamera.stop = () => {}; };
    } catch (e) {
      box.innerHTML = `<div class="rs-cam-msg bad">Kamera tidak bisa dibuka: ${esc(e.message || e.name)}.<br>Pakai mesin scanner / ketik manual.</div>`;
    }
  };
  App.onLeave.push(() => { Kamera.stop(); App.lepasScanner('resi'); });

  /* ---------- tampilan bersama ---------- */
  const badgeStatus = (st) => `<span class="rs-st rs-${STATUS[st].tone}">${App.ic(STATUS[st].ic, 13)} ${STATUS[st].nama}</span>`;
  const badgeKurir = (k) => { const x = KURIR[k] || KURIR.lain; return `<span class="rs-kurir" style="--k:${x.warna}">${esc(x.short)}</span>`; };
  const opt = (obj, val, extra = '') => extra + Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k === val ? 'selected' : ''}>${esc(v.nama || v)}</option>`).join('');
  const hariIni = () => list().filter((r) => dstr(new Date(r.waktu)) === dstr());

  /* ================= SCAN (Siap Kirim & Retur) ================= */
  const halamanScan = (el, mode) => {
    const KIRIM = mode === 'kirim';
    const c = cfg();
    const st = { kurir: App.ls.get('mu_resi_kurir') || c.kurirDefault, mp: App.ls.get('mu_resi_mp') || c.mpDefault, outletId: outletScan() };
    let kameraOn = false, lastCode = '', lastT = 0;
    const sesi = [];
    const semuaOutlet = App.outletId() === 'all';
    const hari = hariIni();
    const nSiap = hari.length, nRet = list().filter((r) => r.returOkAt && dstr(new Date(r.returOkAt)) === dstr()).length;

    el.innerHTML = `<div class="page-head"><div class="ph-ic rs-ph ${KIRIM ? 'kirim' : 'retur'}">${App.ic(KIRIM ? 'send' : 'undo', 22)}</div>
        <div><h1>${KIRIM ? 'Scan Paket Siap Kirim' : 'Scan Paket Retur'}</h1><span class="muted">${KIRIM ? 'Scan semua resi pesanan hari ini → otomatis masuk <b>Siap Di-Pick Up</b>' : 'Scan resi paket yang sudah kembali ke toko → status <b>Retur Diterima Toko</b>'}</span></div>
        <span class="grow"></span><a class="btn" href="#resi">${App.ic('layers', 15)} Daftar Resi</a></div>
      <div class="rs-scan-grid">
        <div>
          <div class="card rs-scanbox ${KIRIM ? 'kirim' : 'retur'}">
            <div class="rs-opts">
              ${semuaOutlet ? `<label class="f">Outlet<select id="rs-out">${App.outletsOf('all').map((o) => `<option value="${o.id}" ${o.id === st.outletId ? 'selected' : ''}>${esc(o.nama)}</option>`).join('')}</select></label>` : ''}
              <label class="f">Ekspedisi<select id="rs-kurir">${opt(KURIR, st.kurir, `<option value="auto" ${st.kurir === 'auto' ? 'selected' : ''}>Deteksi otomatis</option>`)}</select></label>
              ${KIRIM ? `<label class="f">Marketplace<select id="rs-mp">${opt(MP, st.mp)}</select></label>` : ''}
            </div>
            <div class="rs-input"><span class="rs-in-ic">${App.ic('barcode', 22)}</span><input id="rs-no" placeholder="Scan / ketik nomor resi lalu Enter" autocomplete="off" autocapitalize="characters" spellcheck="false" inputmode="text"><button class="btn primary" id="rs-go">Simpan</button></div>
            <div class="rs-actions"><button class="btn" id="rs-cam">${App.ic('camera', 16)} Scan pakai kamera</button><button class="btn" id="rs-bulk">${App.ic('copy', 16)} Tempel banyak resi</button></div>
            <div id="rs-cambox" class="rs-cambox"></div>
            <div id="rs-last" class="rs-last idle"><div class="rs-last-ic">${App.ic('barcode', 30)}</div><div><b>Siap scan</b><span>Arahkan mesin scanner atau kamera ke barcode resi. Kolom di atas otomatis aktif.</span></div></div>
          </div>
        </div>
        <div>
          <div class="grid g2" style="margin-bottom:12px">
            <div class="stat ${KIRIM ? 'hl' : ''}"><div class="lbl">${KIRIM ? 'Discan sesi ini' : 'Retur sesi ini'}</div><div class="val" id="rs-n">0</div><div class="sub" id="rs-nd">0 double</div></div>
            <div class="stat"><div class="lbl">${KIRIM ? 'Total resi hari ini' : 'Total retur diterima hari ini'}</div><div class="val" id="rs-tot">${KIRIM ? nSiap : nRet}</div><div class="sub">${fmtTgl(nowIso())}</div></div>
          </div>
          <div class="card" style="padding:0"><div class="rs-sesi-h"><b>Riwayat scan sesi ini</b><span class="grow"></span><button class="btn sm" id="rs-clear">Bersihkan</button></div>
            <div id="rs-sesi" class="rs-sesi"><div class="muted small" style="padding:16px">Belum ada scan.</div></div></div>
        </div>
      </div>`;

    const inp = $('#rs-no', el);
    const fokus = () => { if (!$('.modal-bg')) inp.focus(); };
    const renderSesi = () => {
      $('#rs-n', el).textContent = sesi.filter((x) => x.jenis !== 'dobel' && x.jenis !== 'gagal').length;
      $('#rs-nd', el).textContent = sesi.filter((x) => x.jenis === 'dobel').length + ' double';
      $('#rs-tot', el).textContent = KIRIM ? hariIni().length : list().filter((r) => r.returOkAt && dstr(new Date(r.returOkAt)) === dstr()).length;
      $('#rs-sesi', el).innerHTML = sesi.slice(0, 200).map((x) => `<div class="rs-row rs-r-${x.jenis}"><span class="rs-dot"></span><div class="grow"><b class="mono">${esc(x.no)}</b><small>${esc(x.judul)}${x.r ? ' · ' + esc(KURIR[x.r.kurir].short) : ''}</small></div><span class="small muted">${x.jam}</span></div>`).join('') || '<div class="muted small" style="padding:16px">Belum ada scan.</div>';
    };
    const tampilHasil = (h) => {
      const box = $('#rs-last', el);
      box.className = 'rs-last ' + h.jenis;
      const ic = { ok: 'check', retur: 'undo', dobel: 'info', warn: 'info', gagal: 'info' }[h.jenis];
      box.innerHTML = `<div class="rs-last-ic">${App.ic(ic, 30)}</div><div><b>${esc(h.judul)}</b><span>${esc(h.isi)}</span></div>`;
      box.classList.remove('flash'); void box.offsetWidth; box.classList.add('flash');
    };
    const proses = (raw, viaBulk) => {
      const h = KIRIM ? scanKirim(raw, st) : scanRetur(raw, st);
      sesi.unshift({ ...h, no: norm(raw) || raw, jam: tstr() });
      if (!viaBulk) { tampilHasil(h); notif(h.jenis, h.judul, h.isi); renderSesi(); }
      return h;
    };
    const kirim = () => { const v = inp.value.trim(); inp.value = ''; if (!v) return fokus(); const banyak = pecah(v); if (banyak.length > 1) prosesBanyak(banyak); else proses(v); fokus(); };
    const prosesBanyak = (arr) => {
      const hs = arr.map((x) => proses(x, true));
      const ok = hs.filter((h) => h.jenis === 'ok' || h.jenis === 'retur').length, db = hs.filter((h) => h.jenis === 'dobel').length, wr = hs.filter((h) => h.jenis === 'warn').length;
      renderSesi();
      tampilHasil({ jenis: db ? 'dobel' : 'ok', judul: `${ok} resi tersimpan${db ? ` · ${db} DOUBLE` : ''}`, isi: `${arr.length} resi diproses${wr ? ` · ${wr} retur tanpa data kirim` : ''}` });
      if (ok) notif(KIRIM ? 'ok' : 'retur', `${ok} resi berhasil discan`, KIRIM ? 'Masuk ke Siap Di-Pick Up' : 'Masuk ke Retur Diterima Toko');
      if (db) setTimeout(() => notif('dobel', `${db} resi DOUBLE`, hs.filter((h) => h.jenis === 'dobel').map((h) => h.r.no).slice(0, 5).join(', ')), 350);
    };

    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); kirim(); } };
    $('#rs-go', el).onclick = kirim;
    App.pasangScanner('resi', (code) => { inp.value = ''; proses(code); });
    $('#rs-kurir', el).onchange = (e) => { st.kurir = e.target.value; App.ls.set('mu_resi_kurir', st.kurir); fokus(); };
    if ($('#rs-mp', el)) $('#rs-mp', el).onchange = (e) => { st.mp = e.target.value; App.ls.set('mu_resi_mp', st.mp); fokus(); };
    if ($('#rs-out', el)) $('#rs-out', el).onchange = (e) => { st.outletId = e.target.value; App.ss.set('mu_resi_outlet', st.outletId); fokus(); };
    $('#rs-clear', el).onclick = () => { sesi.length = 0; renderSesi(); fokus(); };
    $('#rs-cam', el).onclick = () => {
      kameraOn = !kameraOn;
      $('#rs-cam', el).innerHTML = kameraOn ? `${App.ic('camera', 16)} Tutup kamera` : `${App.ic('camera', 16)} Scan pakai kamera`;
      if (!kameraOn) return Kamera.stop();
      bukaKamera($('#rs-cambox', el), (code) => {
        const n = norm(code), t = Date.now();
        if (n === lastCode && t - lastT < 2500) return; /* barcode yang sama masih di depan kamera */
        lastCode = n; lastT = t; proses(code);
      });
    };
    $('#rs-bulk', el).onclick = () => App.modal(KIRIM ? 'Tempel banyak resi (siap kirim)' : 'Tempel banyak resi retur', `
      <p class="small muted" style="margin-top:0">Salin daftar nomor resi dari marketplace (Shopee Seller Centre / ekspor pesanan) lalu tempel di sini. Pisahkan dengan baris baru, spasi, atau koma.</p>
      <textarea id="rs-ta" rows="10" style="width:100%;font-family:var(--font-m)" placeholder="JX1234567890&#10;SPXID0123456789&#10;…"></textarea>
      <p class="small" id="rs-ta-n">0 resi terdeteksi</p>`, {
      foot: '<button class="btn" data-x>Batal</button><button class="btn primary" id="rs-ta-go">Proses semua</button>',
      onMount: (m, close) => {
        const ta = $('#rs-ta', m); ta.focus();
        ta.oninput = () => ($('#rs-ta-n', m).textContent = pecah(ta.value).length + ' resi terdeteksi');
        $('[data-x]', m).onclick = () => { close(); fokus(); };
        $('#rs-ta-go', m).onclick = () => { const arr = pecah(ta.value); if (!arr.length) return toast('Belum ada nomor resi', 'bad'); close(); prosesBanyak(arr); fokus(); };
      },
    });
    el.onclick = (e) => { if (!e.target.closest('input,select,button,textarea,a,video,#rs-cambox')) fokus(); };
    fokus();
  };
  App.views['scan-kirim'] = (el) => halamanScan(el, 'kirim');
  App.views['scan-retur'] = (el) => halamanScan(el, 'retur');

  /* ================= DAFTAR & PELACAKAN ================= */
  const TABS = [
    ['siap', 'Siap Di-Pick Up'], ['jalan', 'Dalam Perjalanan'], ['terkirim', 'Diterima'], ['retur', 'Proses Retur'], ['returOk', 'Retur Diterima'], ['cek', 'Perlu Dicek'], ['semua', 'Semua'],
  ];
  const RENTANG = [['hari', 'Hari ini'], ['7', '7 hari'], ['30', '30 hari'], ['semua', 'Semua']];
  let tab = 'siap', rentang = '7', q = '', fKurir = '', fMp = '', pilih = new Set();

  App.views.resi = (el) => {
    const o = App.outletId();
    const dari = rentang === 'hari' ? dstr() : rentang === 'semua' ? '0000' : addDays(dstr(), -Number(rentang) + 1);
    const basis = list().filter((r) => App.inScope(r.outletId, o) && dstr(new Date(r.waktu)) >= dari);
    const cnt = (f) => basis.filter(f).length;
    const n = {
      siap: cnt((r) => r.status === 'siap'), jalan: cnt((r) => r.status === 'jalan'), terkirim: cnt((r) => r.status === 'terkirim'),
      retur: cnt((r) => r.status === 'retur'), returOk: cnt((r) => r.status === 'returOk'), cek: cnt((r) => !!alertOf(r)), semua: basis.length,
    };
    const ss = q.trim().toUpperCase();
    const rows = basis.filter((r) => (tab === 'semua' ? true : tab === 'cek' ? !!alertOf(r) : r.status === tab)
      && (!fKurir || r.kurir === fKurir) && (!fMp || r.mp === fMp) && (!ss || r.no.includes(norm(ss)) || (r.ket || '').toUpperCase().includes(ss)))
      .sort((a, b) => String(b.waktu).localeCompare(String(a.waktu)));
    pilih = new Set([...pilih].filter((id) => rows.some((r) => r.id === id)));
    const c = cfg();
    const siapApi = c.mode === 'proxy' || !!c.key;
    const rasio = n.semua ? Math.round(((n.terkirim) / Math.max(1, n.terkirim + n.retur + n.returOk)) * 100) : 0;

    el.innerHTML = `<div class="page-head"><div class="ph-ic rs-ph">${App.ic('truck', 22)}</div><div><h1>Pelacakan Resi</h1><span class="muted">J&amp;T Express &amp; Shopee Express · ${esc(App.outletName(o))}</span></div><span class="grow"></span>
        <a class="btn" href="#scan-kirim">${App.ic('send', 15)} Scan Siap Kirim</a><a class="btn" href="#scan-retur">${App.ic('undo', 15)} Scan Retur</a>
        ${boleh() ? `<button class="btn" id="rs-set">${App.ic('settings', 15)} Pengaturan</button>` : ''}</div>
      ${!siapApi ? `<div class="alert warn">${App.ic('info', 16)}<div><b>Pelacakan otomatis belum aktif.</b> Isi API key pelacakan (Binderbyte) di <b>Pengaturan</b> agar status J&amp;T / SPX berubah sendiri. Sementara itu status bisa diubah manual, atau cek satu per satu lewat tombol <b>cekresi.com</b>.</div></div>` : ''}
      <div class="rs-kpi">
        ${[['siap', 'box'], ['jalan', 'truck'], ['terkirim', 'check'], ['retur', 'undo'], ['returOk', 'shield'], ['cek', 'info']].map(([k, ic]) => `
          <button class="rs-k rs-k-${k} ${tab === k ? 'on' : ''}" data-tab="${k}"><span class="rs-k-ic">${App.ic(ic, 18)}</span><span class="rs-k-v">${n[k]}</span><span class="rs-k-l">${(TABS.find((t) => t[0] === k) || [])[1]}</span></button>`).join('')}
      </div>
      <div class="card">
        <div class="rs-bar">
          <div class="chips">${TABS.map(([k, nm]) => `<span class="chip ${tab === k ? 'on' : ''}" data-tab="${k}">${nm} <b>${n[k]}</b></span>`).join('')}</div>
        </div>
        <div class="rs-bar">
          <input id="rs-q" placeholder="Cari nomor resi / catatan…" value="${esc(q)}" style="flex:1;min-width:180px">
          <select id="rs-fk"><option value="">Semua ekspedisi</option>${Object.entries(KURIR).map(([k, v]) => `<option value="${k}" ${fKurir === k ? 'selected' : ''}>${esc(v.nama)}</option>`).join('')}</select>
          <select id="rs-fm"><option value="">Semua marketplace</option>${Object.entries(MP).map(([k, v]) => `<option value="${k}" ${fMp === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
          <div class="chips">${RENTANG.map(([k, nm]) => `<span class="chip ${rentang === k ? 'on' : ''}" data-r="${k}">${nm}</span>`).join('')}</div>
        </div>
        <div class="rs-bar">
          <span class="small muted">${rows.length} resi${n.terkirim + n.retur + n.returOk ? ` · tingkat diterima ${rasio}%` : ''}</span><span class="grow"></span>
          <span class="small" id="rs-prog"></span>
          <button class="btn sm" id="rs-track">${App.ic('activity', 14)} Lacak ${pilih.size ? pilih.size + ' dipilih' : 'semua di tab ini'}</button>
          ${pilih.size ? `<button class="btn sm" id="rs-mass">${App.ic('edit', 14)} Ubah status (${pilih.size})</button>` : ''}
          <button class="btn sm" id="rs-csv">${App.ic('download', 14)} Ekspor CSV</button>
        </div>
        <div class="tbl-wrap"><table class="t rs-t"><thead><tr><th style="width:28px"><input type="checkbox" id="rs-all" ${rows.length && pilih.size === rows.length ? 'checked' : ''}></th><th>No. Resi</th><th>Ekspedisi</th><th>Status</th><th>Update terakhir</th><th>Discan</th><th></th></tr></thead><tbody>
        ${rows.slice(0, 500).map((r) => { const a = alertOf(r); return `<tr data-id="${r.id}" class="${a ? 'rs-alert' : ''}">
          <td><input type="checkbox" data-pick="${r.id}" ${pilih.has(r.id) ? 'checked' : ''}></td>
          <td><b class="mono rs-no" data-open="${r.id}">${esc(r.no)}</b>${r.dobel ? ` <span class="badge warn" title="Pernah discan ganda">×${r.dobel + 1}</span>` : ''}<div class="small muted">${esc(MP[r.mp] || '')}${r.ket ? ' · ' + esc(r.ket) : ''}</div></td>
          <td>${badgeKurir(r.kurir)}</td>
          <td>${badgeStatus(r.status)}${a ? `<div class="rs-warn">${App.ic('info', 12)} ${esc(a)}</div>` : ''}</td>
          <td class="small">${r.cek && r.cek.desc ? `${esc(r.cek.desc).slice(0, 90)}<div class="muted">${r.cek.lokasi ? esc(r.cek.lokasi) + ' · ' : ''}${r.cek.lastAt ? fmtTglJam(r.cek.lastAt) : ''}</div>` : r.cek && r.cek.err ? `<span class="muted">${esc(r.cek.err)}</span>` : '<span class="muted">Belum dilacak</span>'}</td>
          <td class="small">${fmtTglJam(r.waktu)}<div class="muted">${esc(App.userName(r.userId))}</div></td>
          <td class="num"><button class="btn sm" data-open="${r.id}">Detail</button></td></tr>`; }).join('') || `<tr><td colspan="7"><div class="rs-empty">${App.ic('box', 28)}<b>Belum ada resi di sini</b><span>Mulai dari menu <a href="#scan-kirim">Scan Siap Kirim</a>.</span></div></td></tr>`}
        </tbody></table></div>
        ${rows.length > 500 ? `<p class="small muted">Menampilkan 500 dari ${rows.length} resi. Persempit pencarian.</p>` : ''}
      </div>`;

    const re = () => App.views.resi(el);
    $$('[data-tab]', el).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; pilih.clear(); re(); }));
    $$('[data-r]', el).forEach((b) => (b.onclick = () => { rentang = b.dataset.r; re(); }));
    let tq; $('#rs-q', el).oninput = (e) => { q = e.target.value; clearTimeout(tq); tq = setTimeout(() => { re(); const i = $('#rs-q', el); i.focus(); i.setSelectionRange(q.length, q.length); }, 250); };
    $('#rs-fk', el).onchange = (e) => { fKurir = e.target.value; re(); };
    $('#rs-fm', el).onchange = (e) => { fMp = e.target.value; re(); };
    $$('[data-open]', el).forEach((b) => (b.onclick = () => detail(list().find((r) => r.id === b.dataset.open), re)));
    $$('[data-pick]', el).forEach((b) => (b.onchange = () => { b.checked ? pilih.add(b.dataset.pick) : pilih.delete(b.dataset.pick); re(); }));
    $('#rs-all', el).onchange = (e) => { pilih = new Set(e.target.checked ? rows.map((r) => r.id) : []); re(); };
    if ($('#rs-set', el)) $('#rs-set', el).onclick = () => pengaturan(re);
    $('#rs-track', el).onclick = async () => {
      const target = (pilih.size ? rows.filter((r) => pilih.has(r.id)) : rows).filter((r) => r.status !== 'returOk');
      if (!target.length) return toast('Tidak ada resi untuk dilacak');
      if (!siapApi) return pengaturan(re);
      $('#rs-track', el).disabled = true;
      await App.resiLacakBanyak(target, { onProgress: (i, t) => { const p = $('#rs-prog', el); if (p) p.textContent = `Melacak ${i}/${t}…`; } });
      re();
    };
    if ($('#rs-mass', el)) $('#rs-mass', el).onclick = () => ubahStatusMassal(rows.filter((r) => pilih.has(r.id)), () => { pilih.clear(); re(); });
    $('#rs-csv', el).onclick = () => App.csv(`resi-${tab}-${dstr()}.csv`, [
      ['No Resi', 'Ekspedisi', 'Marketplace', 'Status', 'Perlu dicek', 'Update terakhir', 'Lokasi', 'Waktu update', 'Penerima', 'Discan', 'Oleh', 'Dalam perjalanan', 'Diterima', 'Retur', 'Retur diterima toko', 'Catatan'],
      ...rows.map((r) => [r.no, KURIR[r.kurir].nama, MP[r.mp] || '', STATUS[r.status].nama, alertOf(r), (r.cek && r.cek.desc) || '', (r.cek && r.cek.lokasi) || '', r.cek && r.cek.lastAt ? fmtTglJam(r.cek.lastAt) : '', (r.cek && r.cek.penerima) || '',
        fmtTglJam(r.waktu), App.userName(r.userId), r.jalanAt ? fmtTglJam(r.jalanAt) : '', r.terkirimAt ? fmtTglJam(r.terkirimAt) : '', r.returAt ? fmtTglJam(r.returAt) : '', r.returOkAt ? fmtTglJam(r.returOkAt) : '', r.ket || '']),
    ]);
  };

  const ubahStatusMassal = (arr, done) => App.modal(`Ubah status ${arr.length} resi`, `
    <p class="small muted" style="margin-top:0">Contoh: setelah kurir datang mengambil paket, pilih semua di tab <b>Siap Di-Pick Up</b> lalu ubah ke <b>Dalam Perjalanan</b>.</p>
    <div class="rs-stpick">${Object.entries(STATUS).map(([k]) => `<label><input type="radio" name="rs-st" value="${k}" ${k === 'jalan' ? 'checked' : ''}> ${badgeStatus(k)}</label>`).join('')}</div>`, {
    foot: '<button class="btn" data-x>Batal</button><button class="btn primary" id="rs-ok">Simpan</button>',
    onMount: (m, close) => {
      $('[data-x]', m).onclick = close;
      $('#rs-ok', m).onclick = () => {
        const s = $('input[name=rs-st]:checked', m).value;
        let k = 0; arr.forEach((r) => { if (setStatus(r, s, 'Manual → ' + STATUS[s].nama)) { k++; if (s === 'returOk') r.returBy = me(); } });
        App.log('ubah status resi', `${k} resi → ${STATUS[s].nama}`); App.save(); close();
        notif('ok', `${k} resi diperbarui`, STATUS[s].nama); done();
      };
    },
  });

  /* ---------- detail resi + linimasa ---------- */
  const detail = (r, done) => {
    if (!r) return;
    const a = alertOf(r);
    const hist = (r.cek && r.cek.history) || [];
    const langkah = [['Discan siap kirim', r.waktu], ['Dalam perjalanan', r.jalanAt], ['Diterima pembeli', r.terkirimAt], ['Proses retur', r.returAt], ['Retur diterima toko', r.returOkAt]].filter((x) => x[1]);
    App.modal('Resi ' + r.no, `
      <div class="rs-dt-h">${badgeKurir(r.kurir)} ${badgeStatus(r.status)} <span class="muted small">${esc(MP[r.mp] || '')} · ${esc(App.outletName(r.outletId))}</span></div>
      ${a ? `<div class="alert bad">${App.ic('info', 16)}<div><b>Perlu dicek:</b> ${esc(a)}</div></div>` : ''}
      <div class="rs-steps">${langkah.map(([t, w]) => `<div><b>${t}</b><span>${fmtTglJam(w)}</span></div>`).join('')}</div>
      ${r.cek && (r.cek.penerima || r.cek.tujuan) ? `<p class="small"><b>Penerima:</b> ${esc(r.cek.penerima || '-')} ${r.cek.tujuan ? '· <b>Tujuan:</b> ' + esc(r.cek.tujuan) : ''}</p>` : ''}
      <h3 style="margin-top:14px">Riwayat ekspedisi ${r.cek && r.cek.at ? `<span class="small muted">· dicek ${fmtTglJam(r.cek.at)}</span>` : ''}</h3>
      <div class="rs-tl">${hist.length ? hist.map((h, i) => `<div class="${i === 0 ? 'on' : ''}"><b>${esc(h.desc)}</b><span>${esc(h.date)}${h.loc ? ' · ' + esc(h.loc) : ''}</span></div>`).join('') : `<p class="small muted">${esc((r.cek && r.cek.err) || 'Belum ada data pelacakan. Klik "Lacak sekarang".')}</p>`}</div>
      <label class="f" style="margin-top:12px">Catatan (no. pesanan, nama pembeli, dll.)<input id="rs-ket" value="${esc(r.ket || '')}"></label>
      <div class="rs-dt-row"><label class="f">Ekspedisi<select id="rs-dk">${opt(KURIR, r.kurir)}</select></label><label class="f">Marketplace<select id="rs-dm">${opt(MP, r.mp)}</select></label></div>
      <details style="margin-top:10px"><summary class="small">Log aktivitas (${(r.log || []).length})</summary><div class="small">${(r.log || []).map((l) => `<div>${fmtTglJam(l.t)} · ${esc(l.aksi)} · <span class="muted">${esc(App.userName(l.u))}</span></div>`).join('')}</div></details>`, {
      wide: true,
      foot: `${boleh() ? '<button class="btn danger" id="rs-del">Hapus</button>' : ''}<span class="grow"></span>
        <a class="btn" target="_blank" rel="noopener" href="https://cekresi.com/?noresi=${encodeURIComponent(r.no)}">cekresi.com</a>
        <button class="btn" id="rs-st">Ubah status</button><button class="btn" id="rs-lacak">${App.ic('activity', 14)} Lacak sekarang</button><button class="btn primary" id="rs-sv">Simpan</button>`,
      onMount: (m, close) => {
        const simpan = () => { r.ket = $('#rs-ket', m).value.trim(); r.kurir = $('#rs-dk', m).value; r.mp = $('#rs-dm', m).value; App.save(); };
        $('#rs-sv', m).onclick = () => { simpan(); close(); toast('Tersimpan', 'good'); done(); };
        $('#rs-lacak', m).onclick = async () => {
          simpan(); $('#rs-lacak', m).disabled = true; $('#rs-lacak', m).textContent = 'Melacak…';
          try { const s = await lacak(r); App.save(); close(); notif(s ? 'ok' : 'warn', s ? 'Status berubah: ' + STATUS[s].nama : 'Pelacakan selesai', (r.cek && (r.cek.desc || r.cek.err)) || ''); detail(r, done); done(); }
          catch (e) { notif('gagal', 'Pelacakan gagal', e.message); $('#rs-lacak', m).disabled = false; $('#rs-lacak', m).textContent = 'Lacak sekarang'; }
        };
        $('#rs-st', m).onclick = () => { simpan(); close(); ubahStatusMassal([r], done); };
        if ($('#rs-del', m)) $('#rs-del', m).onclick = async () => {
          if (!(await App.ask(`Hapus resi ${r.no}?`, { ok: 'Hapus', danger: true }))) return;
          DB.resi = list().filter((x) => x.id !== r.id); App.log('hapus resi', r.no); App.save(); close(); done();
        };
      },
    });
  };

  /* ---------- pengaturan pelacakan ---------- */
  const pengaturan = (done) => {
    const c = cfg();
    App.modal('Pengaturan Pelacakan Resi', `
      <p class="small muted" style="margin-top:0">Pelacakan otomatis memakai layanan API cek resi (format <b>Binderbyte</b>, mendukung J&amp;T <code>jnt</code> &amp; Shopee Express <code>spx</code>). Daftar di binderbyte.com untuk mendapat API key.</p>
      <label class="f">Cara terhubung<select id="p-mode">
        <option value="direct" ${c.mode === 'direct' ? 'selected' : ''}>Langsung dari aplikasi (API key disimpan di data toko)</option>
        <option value="proxy" ${c.mode === 'proxy' ? 'selected' : ''}>Lewat server (Edge Function "resi-track", API key aman di server)</option></select></label>
      <label class="f" style="margin-top:10px" id="p-key-l">API key Binderbyte<input id="p-key" value="${esc(c.key)}" autocomplete="off" placeholder="contoh: 1a2b3c…"></label>
      <div class="rs-dt-row" style="margin-top:10px">
        <label class="f">Lacak otomatis tiap (menit)<input id="p-int" type="number" min="15" value="${c.interval}"></label>
        <label class="f">Ekspedisi bawaan<select id="p-kur">${opt(KURIR, c.kurirDefault, `<option value="auto" ${c.kurirDefault === 'auto' ? 'selected' : ''}>Deteksi otomatis</option>`)}</select></label>
        <label class="f">Marketplace bawaan<select id="p-mp">${opt(MP, c.mpDefault)}</select></label></div>
      <h3 style="margin-top:14px">Batas "Perlu Dicek"</h3>
      <div class="rs-dt-row">
        <label class="f">Belum di-pick up (hari)<input id="p-pu" type="number" min="1" value="${c.pickupHari}"></label>
        <label class="f">Tanpa pergerakan (hari)<input id="p-mc" type="number" min="1" value="${c.macetHari}"></label>
        <label class="f">Retur belum kembali (hari)<input id="p-rt" type="number" min="1" value="${c.returHari}"></label></div>`, {
      wide: true,
      foot: '<button class="btn" data-x>Batal</button><button class="btn primary" id="p-ok">Simpan</button>',
      onMount: (m, close) => {
        const sync = () => ($('#p-key-l', m).style.display = $('#p-mode', m).value === 'proxy' ? 'none' : '');
        $('#p-mode', m).onchange = sync; sync();
        $('[data-x]', m).onclick = close;
        $('#p-ok', m).onclick = () => {
          DB.settings.resiApi = { ...c, mode: $('#p-mode', m).value, key: $('#p-key', m).value.trim(), interval: Math.max(15, num($('#p-int', m).value) || 60),
            kurirDefault: $('#p-kur', m).value, mpDefault: $('#p-mp', m).value, pickupHari: num($('#p-pu', m).value) || 2, macetHari: num($('#p-mc', m).value) || 4, returHari: num($('#p-rt', m).value) || 7 };
          App.log('pengaturan pelacakan resi', DB.settings.resiApi.mode); App.save(); close(); toast('Pengaturan resi tersimpan', 'good'); done && done();
        };
      },
    });
  };

  /* ringkasan untuk modul lain (mis. dashboard) */
  App.resiRingkas = () => { const b = list(); return { siap: b.filter((r) => r.status === 'siap').length, jalan: b.filter((r) => r.status === 'jalan').length, cek: b.filter((r) => alertOf(r)).length }; };
  App._resiTest = { norm, pecah, tebakKurir, olahJawaban, alertOf, scanKirim, scanRetur };
})();
