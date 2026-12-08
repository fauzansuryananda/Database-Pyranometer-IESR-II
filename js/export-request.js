/* Permintaan Export Data (mode viewer).
   Viewer tidak mengunduh langsung: tombol "Export Data" dan ikon unduh di kartu grafik membuka formulir ini.
   Formulir dikirim ke email admin lewat Formspree (endpoint di js/config.js -> EXPORT_REQUEST.endpoint).
   Uploader/admin yang sudah login tetap mengunduh langsung seperti biasa. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const CFG = window.EXPORT_REQUEST || {};
  const Home = window.PyranoHome, Cloud = () => window.PyranoCloud;
  const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const MODE_TXT = { year: 'Per Tahun', month: 'Per Bulan', range: 'Rentang Tanggal' };
  const KIND_TXT = { hourly: 'grafik Hourly Pyranometer', energy: 'grafik Monthly Solar Energy', daily: 'grafik Solar Energy per hari', monthly: 'grafik Solar Energy per bulan', matrix: 'Matrix Pivot', all: 'seluruh data' };
  const modal = $('#rqModal'), form = $('#rqForm'), status = $('#rqStatus'), sendBtn = $('#rqSend');
  const noteEl = form.querySelector('.rq-note'), NOTE0 = noteEl.textContent;
  let mode = 'year', ctx = {}, sending = false, lastSent = 0;

  const realSensors = () => ((Home && Home.sensors()) || []).filter(s => !s.sample);
  const endpointOk = () => /^https:\/\/formspree\.io\/f\/[A-Za-z0-9]+$/.test(CFG.endpoint || '');

  /* ---------- gerbang akses ---------- */
  window.PyranoGate = {
    blocked: () => { const c = Cloud(); return !(c && c.canUpload && c.canUpload()); },   // viewer / belum login
    request: opts => open(opts || {})
  };

  /* ---------- seg kecil (Per Tahun / Per Bulan / Rentang Tanggal) ---------- */
  const seg = $('#rqMode'), thumb = seg.querySelector('.thumb'), segBtns = [...seg.querySelectorAll('button')];
  function placeThumb() {
    const b = segBtns.find(x => x.dataset.v === mode); if (!b || !b.offsetWidth) return;
    thumb.style.width = b.offsetWidth + 'px'; thumb.style.transform = `translateX(${b.offsetLeft - 3}px)`;
  }
  function setMode(m) {
    mode = m;
    segBtns.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === m)));
    $('#rqYearWrap').hidden = m === 'range'; $('#rqMonthWrap').hidden = m !== 'month';
    $('#rqFromWrap').hidden = $('#rqToWrap').hidden = m !== 'range';
    placeThumb(); clearErr();
  }
  segBtns.forEach(b => b.addEventListener('click', () => setMode(b.dataset.v)));

  /* ---------- isian pilihan ---------- */
  function sensorYears(id) {
    const list = id === 'all' ? realSensors() : realSensors().filter(s => String(s.id) === String(id));
    const ys = list.filter(s => s.first_year).flatMap(s => { const a = []; for (let y = s.first_year; y <= s.last_year; y++) a.push(y); return a; });
    return [...new Set(ys)].sort((a, b) => b - a);
  }
  function fillYears(keep) {
    const ys = sensorYears($('#rqSensor').value), el = $('#rqYear');
    if (!ys.length) ys.push(new Date().getFullYear());
    el.innerHTML = ys.map(y => `<option value="${y}">${y}</option>`).join('');
    el.value = ys.includes(+keep) ? keep : ys[0];
    const lo = Math.min(...ys), hi = Math.max(...ys);
    $('#rqFrom').min = $('#rqTo').min = `${lo}-01-01`; $('#rqFrom').max = $('#rqTo').max = `${hi}-12-31`;
  }
  $('#rqSensor').addEventListener('change', () => fillYears($('#rqYear').value));
  $('#rqMonth').innerHTML = MONTHS.map((m, i) => `<option value="${i + 1}">${m}</option>`).join('');

  /* ---------- buka formulir ---------- */
  function currentViewState() {   // ambil pilihan periode yang sedang tampil di halaman analisis
    if (!Home || Home.view() !== 'analysis') return {};
    const annual = document.querySelector('#segGlobal [aria-pressed="true"]')?.dataset.v === 'annual';
    return { mode: annual ? 'year' : 'month', year: $('#selYear')?.value, month: $('#selMonth')?.value };
  }
  function open(opts) {
    ctx = opts || {};
    const sensors = realSensors(), cur = Cloud() && Cloud().currentSensor ? Cloud().currentSensor() : null;
    const fromAnalysis = Home && Home.view() === 'analysis' && cur && !cur.sample;
    const sel = $('#rqSensor');
    sel.innerHTML = `<option value="all">Semua sensor</option>` + sensors.map(s => `<option value="${s.id}">${s.name || s.code}</option>`).join('');
    sel.value = fromAnalysis ? String(cur.id) : 'all';
    const st = currentViewState();
    fillYears(st.year);
    if (st.month) $('#rqMonth').value = st.month;
    setMode(fromAnalysis && st.mode ? st.mode : 'year');
    const what = ctx.kind ? KIND_TXT[ctx.kind] || '' : '';
    const hint = $('#rqCtx');
    hint.hidden = !(what || fromAnalysis);
    hint.textContent = fromAnalysis ? `Terisi otomatis dari halaman sensor ${cur.name || cur.code}${what ? ` (${what})` : ''}.` : (what ? `Diminta dari ${what}.` : '');
    showStatus(endpointOk() ? '' : 'warn', endpointOk() ? '' : 'Pengiriman belum diaktifkan: admin perlu mengisi alamat Formspree di js/config.js (EXPORT_REQUEST.endpoint).');
    noteEl.textContent = NOTE0; clearErr(); $('#rqBody').hidden = false; sendBtn.hidden = false; $('#rqCancel').textContent = 'Batal';
    modal.hidden = false; placeThumb(); setTimeout(() => $('#rqName').focus(), 60);
  }
  const close = () => { if (!sending) modal.hidden = true; };
  $('#rqClose').addEventListener('click', close); $('#rqCancel').addEventListener('click', close);
  modal.addEventListener('mousedown', e => { if (e.target === modal) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close(); });

  /* ---------- status & validasi ---------- */
  function showStatus(kind, text) {
    status.hidden = !text; status.textContent = text || ''; status.dataset.kind = kind || '';
  }
  function clearErr() { form.querySelectorAll('.rq-err').forEach(e => e.remove()); form.querySelectorAll('[aria-invalid]').forEach(e => e.removeAttribute('aria-invalid')); }
  function err(el, text) {
    el.setAttribute('aria-invalid', 'true');
    const p = document.createElement('small'); p.className = 'rq-err'; p.textContent = text; el.closest('.rq-f').appendChild(p);
  }
  function validate() {
    clearErr(); let first = null;
    const bad = (el, t) => { err(el, t); first = first || el; };
    if (mode === 'range') {
      const f = $('#rqFrom'), t = $('#rqTo');
      if (!f.value) bad(f, 'Pilih tanggal mulai.');
      if (!t.value) bad(t, 'Pilih tanggal selesai.');
      if (f.value && t.value && f.value > t.value) bad(t, 'Tanggal selesai harus setelah tanggal mulai.');
    }
    const nm = $('#rqName'), em = $('#rqEmail'), pu = $('#rqPurpose');
    if (nm.value.trim().length < 3) bad(nm, 'Isi nama dan instansi Anda.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em.value.trim())) bad(em, 'Masukkan alamat email yang valid.');
    if (pu.value.trim().length < 10) bad(pu, 'Jelaskan keperluan data minimal beberapa kata.');
    if (first) first.focus();
    return !first;
  }
  const periodText = () => {
    if (mode === 'year') return $('#rqYear').value;
    if (mode === 'month') return `${MONTHS[+$('#rqMonth').value - 1]} ${$('#rqYear').value}`;
    return `${$('#rqFrom').value} s/d ${$('#rqTo').value}`;
  };

  /* ---------- kirim ---------- */
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (sending) return;
    if (!validate()) { showStatus('err', 'Periksa kembali isian yang ditandai.'); return; }
    if (!endpointOk()) { showStatus('warn', 'Pengiriman belum diaktifkan: admin perlu mengisi alamat Formspree di js/config.js (EXPORT_REQUEST.endpoint).'); return; }
    if (Date.now() - lastSent < 8000) { showStatus('warn', 'Mohon tunggu beberapa detik sebelum mengirim lagi.'); return; }
    if ($('#rqGotcha').value) return;                                   // jebakan bot
    const sSel = $('#rqSensor'), sensorTxt = sSel.value === 'all' ? 'Semua sensor' : sSel.selectedOptions[0].textContent;
    const payload = {
      _subject: `[IESR Pyranometer] Permintaan export data — ${sensorTxt}`,
      name: $('#rqName').value.trim(), email: $('#rqEmail').value.trim(), purpose: $('#rqPurpose').value.trim(),
      sensor: sensorTxt, rentang_waktu: MODE_TXT[mode], periode: periodText(),
      asal_permintaan: ctx.kind ? (KIND_TXT[ctx.kind] || ctx.kind) : 'tombol Export Data',
      halaman: /^https?:/.test(location.href) ? location.href : '(dashboard lokal)', waktu_permintaan: new Date().toISOString(),
      _gotcha: ''
    };
    sending = true; sendBtn.disabled = true; sendBtn.textContent = 'Mengirim…'; showStatus('info', 'Mengirim permintaan ke admin…');
    try {
      const res = await fetch(CFG.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload) });
      if (res.status === 429) throw new Error('Terlalu banyak permintaan. Coba lagi dalam satu menit.');
      if (!res.ok) { let m = ''; try { const j = await res.json(); m = (j.errors && j.errors.map(x => x.message).join('; ')) || j.error || ''; } catch (x) { /* abaikan */ } throw new Error(m || `Server menolak permintaan (${res.status}).`); }
      lastSent = Date.now();
      $('#rqBody').hidden = true; sendBtn.hidden = true; $('#rqCancel').textContent = 'Tutup';
      showStatus('ok', `Permintaan terkirim. Admin akan memproses dan mengirim data (${sensorTxt}, ${periodText()}) ke ${payload.email}.`);
      noteEl.textContent = 'Institute for Essential Services Reform (IESR)';
      form.reset();
    } catch (err2) {
      const net = /Failed to fetch|NetworkError|Load failed/i.test(err2.message);
      showStatus('err', net ? 'Tidak bisa terhubung ke layanan pengiriman. Periksa koneksi internet lalu coba lagi.' : err2.message);
    }
    sending = false; sendBtn.disabled = false; sendBtn.textContent = 'Kirim Permintaan';
  });

  window.addEventListener('resize', () => { if (!modal.hidden) placeThumb(); });
})();
