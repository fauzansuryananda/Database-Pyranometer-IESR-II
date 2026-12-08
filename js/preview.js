/* Preview data: tombol folder di sidebar membuka tabel ringkasan per jam milik sensor yang sedang dipilih.
   Sumber data sama dengan halaman analisis (get_years + get_dashboard_data), jadi viewer tanpa login tetap bisa melihat. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const Home = window.PyranoHome, App = window.PyranoApp || {};
  if (!Home) return;

  const MONTH_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const pad2 = n => String(n).padStart(2, '0');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const nf = (v, d) => (v == null || !isFinite(v) ? '—' : Number(v).toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }));

  const modal = $('#pvModal'), selYear = $('#pvYear'), selMonth = $('#pvMonth');
  const P = { sensor: null, years: [], year: null, month: null, rows: [], cache: new Map(), token: 0 };

  const cloud = () => window.PyranoCloud;
  const errText = e => (cloud() && cloud().errText ? cloud().errText(e) : (e && e.message) || String(e));

  function setEmpty(text) {
    $('#pvEmpty').hidden = !text; $('#pvEmpty').textContent = text || '';
    $('#pvWrap').hidden = !!text; $('#pvControls').hidden = !!text;
  }

  async function fetchRows(s, year) {
    const key = s.id + '|' + year;
    if (P.cache.has(key)) return P.cache.get(key);
    let rows;
    if (s.sample) rows = (window.PYRANO_DATA && window.PYRANO_DATA.rows) || [];
    else rows = await cloud().previewRows(s.id, year);
    P.cache.set(key, rows);
    return rows;
  }

  function renderTable() {
    const m = P.month, year = P.year;
    const rows = P.rows.filter(r => r[0] === m);
    let sum = 0; rows.forEach(r => { sum += +r[3] || 0; });
    $('#pvInfo').textContent = `${rows.length.toLocaleString('id-ID')} baris · Σ ${nf(sum, 2)} kWh/m²`;
    $('#pvTable').innerHTML = '<thead><tr><th>Tanggal</th><th>Jam</th><th class="n">kWh/m²</th><th class="n">Rata-rata W/m²</th><th class="n">Sampel</th></tr></thead><tbody>'
      + rows.map(r => `<tr><td>${year}-${pad2(r[0])}-${pad2(r[1])}</td><td>${pad2(r[2])}:00</td><td class="n">${nf(r[3], 4)}</td><td class="n">${nf(r[4], 2)}</td><td class="n">${r[5] == null ? '—' : r[5]}</td></tr>`).join('')
      + '</tbody>';
    $('#pvWrap').scrollTop = 0;
  }

  function fillMonths() {
    const months = [...new Set(P.rows.map(r => r[0]))].sort((a, b) => a - b);
    if (!months.length) { setEmpty(`Tidak ada data untuk tahun ${P.year}.`); return false; }
    selMonth.innerHTML = months.map(m => `<option value="${m}">${MONTH_ID[m - 1]}</option>`).join('');
    P.month = months.includes(P.month) ? P.month : months[0];
    selMonth.value = P.month;
    return true;
  }

  async function loadYear(year) {
    const tk = ++P.token;
    setEmpty('Memuat data…');
    try {
      const rows = await fetchRows(P.sensor, year);
      if (tk !== P.token) return;                 // ada permintaan yang lebih baru
      P.year = year; P.rows = rows; selYear.value = year;
      if (!rows.length) { setEmpty(`Tidak ada data untuk tahun ${year}.`); return; }
      setEmpty('');
      if (fillMonths()) renderTable();
    } catch (err) { if (tk === P.token) setEmpty('Gagal memuat data: ' + errText(err)); }
  }

  async function open() {
    const id = Home.selectedId(), s = id != null ? Home.byId(id) : (Home.sensors()[0] || null);
    if (!s) { if (App.toast) App.toast('Belum ada sensor. Pilih sensor dulu.'); return; }
    P.sensor = s; P.cache.clear(); P.years = []; P.rows = []; P.year = null; P.month = null;
    const tk = ++P.token;
    $('#pvTitle').textContent = 'Preview Data';
    $('#pvSub').textContent = `Sensor: ${s.name || s.code}`;
    $('#pvOpen').disabled = false;
    $('#pvTable').innerHTML = ''; $('#pvInfo').textContent = '';
    setEmpty('Memuat data…');
    modal.hidden = false; $('#pvClose').focus();
    try {
      const years = s.sample ? [2023] : await cloud().previewYears(s.id);
      if (tk !== P.token) return;
      if (!years.length) { setEmpty(`Sensor "${s.name || s.code}" belum punya data.`); return; }
      P.years = years;
      selYear.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
      await loadYear(years[0]);
    } catch (err) { if (tk === P.token) setEmpty('Gagal memuat data: ' + errText(err)); }
  }

  function close() { modal.hidden = true; P.token++; }

  selYear.addEventListener('change', e => { P.month = null; loadYear(+e.target.value); });
  selMonth.addEventListener('change', e => { P.month = +e.target.value; renderTable(); });
  $('#pvClose').addEventListener('click', close);
  $('#pvCancel').addEventListener('click', close);
  modal.addEventListener('mousedown', e => { if (e.target === modal) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close(); });
  $('#pvOpen').addEventListener('click', () => { const s = P.sensor; close(); if (s) Home.open(s.id); });

  window.PyranoPreview = { open, close };
})();
