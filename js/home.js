/* Beranda: peta lokasi sensor (MapLibre), tabel "Data Collection", navigasi sidebar, peta mini di halaman analisis. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const App = window.PyranoApp || {};
  const MC = window.MAP_CONFIG || {};
  const PIN = '<svg viewBox="0 0 34 44" width="34" height="44" aria-hidden="true"><path d="M17 1C8.7 1 2 7.6 2 15.8 2 27 17 43 17 43s15-16 15-27.2C32 7.6 25.3 1 17 1z" fill="currentColor" stroke="#fff" stroke-width="2"/><circle cx="17" cy="16" r="5.5" fill="#fff"/></svg>';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const hasXY = s => s && s.latitude != null && s.longitude != null && isFinite(s.latitude) && isFinite(s.longitude);
  const fmtLat = v => (App.fmtLat ? App.fmtLat(v) : String(v));
  const fmtLon = v => (App.fmtLon ? App.fmtLon(v) : String(v));
  const yearsText = s => (s.first_year ? (s.first_year === s.last_year ? String(s.first_year) : `${s.first_year} - ${s.last_year}`) : '-');
  const POP_OFFSET = { top: [0, 8], 'top-left': [0, 8], 'top-right': [0, 8], bottom: [0, -35], 'bottom-left': [0, -35], 'bottom-right': [0, -35], left: [14, -16], right: [-14, -16] };
  const PENCIL = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 20h4L19 9a2.1 2.1 0 00-3-3L5 17v3zM14.5 7.5l3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const INDONESIA = { center: [118, -2.5], zoom: 3.6 };

  const H = { admin: false, list: [], selected: null, view: 'home', markers: new Map(), maps: {}, mapMsgShown: false, err: '', onOpen: null };

  /* ---------- peta ---------- */
  function styleSpec(kind) {
    if (MC.mapboxToken) {
      const sid = kind === 'sat' ? (MC.mapboxStylePreview || 'satellite-streets-v12') : (MC.mapboxStyle || 'streets-v12');
      return {
        version: 8,
        sources: { base: { type: 'raster', tileSize: 512, maxzoom: 22, attribution: kind === 'sat' ? '© Mapbox © Maxar © OpenStreetMap' : '© Mapbox © OpenStreetMap',
          tiles: [`https://api.mapbox.com/styles/v1/mapbox/${sid}/tiles/512/{z}/{x}/{y}@2x?access_token=${MC.mapboxToken}`] } },
        layers: [{ id: 'base', type: 'raster', source: 'base' }]
      };
    }
    return 'https://tiles.openfreemap.org/styles/bright';
  }
  function mapNotice(box, text) {
    let n = box.querySelector('.map-msg');
    if (!n) { n = document.createElement('div'); n.className = 'map-msg'; box.appendChild(n); }
    n.textContent = text; n.hidden = !text;
  }
  // tampilan awal Indonesia; diulang setelah ukuran kontainer stabil agar tidak bergeser
  function resetView(map) { const go = () => { map.resize(); map.jumpTo(INDONESIA); }; go(); setTimeout(go, 150); setTimeout(go, 700); }
  const note = (box, t) => mapNotice(box, H.err || t || '');
  // lapisan blur halus di atas peta pratinjau bila belum ada koordinat untuk ditampilkan
  function veil(box, text) {
    let v = box.querySelector('.map-veil');
    if (!text) { if (v) v.hidden = true; return; }
    if (!v) { v = document.createElement('div'); v.className = 'map-veil'; v.innerHTML = '<span></span>'; box.appendChild(v); }
    v.firstChild.textContent = text; v.hidden = false;
  }
  const VEIL_PICK = 'Pilih sensor berkoordinat untuk pratinjau lokasi';
  function makeMap(id, opt) {
    const el = $(id), box = el.parentElement;
    if (!window.maplibregl) { mapNotice(box, 'Library peta (MapLibre) tidak termuat.'); return null; }
    let m;
    try {
      m = new maplibregl.Map({ container: el, style: styleSpec(opt.kind), center: opt.center || INDONESIA.center, zoom: opt.zoom == null ? INDONESIA.zoom : opt.zoom,
        attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false });
    } catch (e) { mapNotice(box, 'Peta tidak bisa dibuat (WebGL tidak tersedia?).'); return null; }
    m.touchZoomRotate.disableRotation();
    if (opt.nav !== false) m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    m.on('error', e => {
      if (H.mapMsgShown) return;
      const msg = String((e && e.error && e.error.message) || '');
      let txt = '';
      if (/401|403|token|Unauthorized|Forbidden/i.test(msg)) txt = 'Token peta ditolak. Periksa mapboxToken di js/config.js.';
      else if (/Failed to fetch|NetworkError|Load failed|tile|style/i.test(msg)) txt = 'Peta tidak bisa dimuat. Periksa koneksi internet.';
      if (txt) { H.mapMsgShown = true; H.err = txt; ['#mapMain', '#mapDetail', '#mapMini'].forEach(i => { const e2 = $(i); if (e2) mapNotice(e2.parentElement, txt); }); }
    });
    return m;
  }
  const mainMap = () => H.maps.main || (H.maps.main = makeMap('#mapMain', {}));
  const detailMap = () => H.maps.detail || (H.maps.detail = makeMap('#mapDetail', { nav: true, kind: 'sat' }));
  const miniMap = () => H.maps.mini || (H.maps.mini = makeMap('#mapMini', { nav: true, kind: 'sat' }));

  function popupHtml(s) {
    return `<img class="sp-logo" src="images/logo.png" alt="" onerror="this.style.display='none'">
      <dl class="sp-row"><dt>Sensor name</dt><dd>: ${esc(s.name || s.code)}</dd><dt>Latitude</dt><dd>: ${fmtLat(s.latitude)}</dd>
      <dt>Longitude</dt><dd>: ${fmtLon(s.longitude)}</dd><dt>Available data</dt><dd>: ${yearsText(s)}</dd></dl>
      <button type="button" class="sp-go" data-open="${esc(s.id)}">Lihat analisis →</button>`;
  }
  function pinEl() { const d = document.createElement('div'); d.className = 'pin'; d.innerHTML = PIN; return d; }
  function drawMarkers() {
    H.markers.forEach(m => { m.marker.remove(); if (m.popup) m.popup.remove(); }); H.markers.clear();
    const map = mainMap(); if (!map) return;
    const pts = [];
    H.list.filter(hasXY).forEach(s => {
      const el = pinEl(), popup = new maplibregl.Popup({ offset: POP_OFFSET, closeButton: true, closeOnClick: false, className: 'sensor-pop', maxWidth: '240px' }).setHTML(popupHtml(s));
      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([s.longitude, s.latitude]).addTo(map);
      el.addEventListener('click', e => { e.stopPropagation(); select(s.id, { fly: false }); });
      popup.on('open', () => { const b = popup.getElement().querySelector('[data-open]'); if (b) b.addEventListener('click', () => open(s.id)); });
      H.markers.set(s.id, { marker, el, popup }); pts.push([s.longitude, s.latitude]);
    });
    resetView(map);
    note(map.getContainer().parentElement, pts.length ? '' : 'Belum ada sensor dengan koordinat. Koordinat diinput admin saat menambahkan data.');
  }

  /* ---------- tabel ---------- */
  function renderTable() {
    const q = ($('#sensorSearch').value || '').trim().toLowerCase(), box = $('#sensorRows');
    const rows = H.list.filter(s => !q || [s.name, s.code, s.location].some(v => String(v || '').toLowerCase().includes(q)));
    if (!rows.length) { box.innerHTML = `<div class="empty">${H.list.length ? 'Tidak ada sensor yang cocok.' : 'Belum ada sensor.'}</div>`; return; }
    box.innerHTML = rows.map((s, i) => `<div class="tr${s.id === H.selected ? ' is-selected' : ''}" role="row" tabindex="0" data-id="${esc(s.id)}">
      <span>${i + 1}</span><span>${esc(s.name || s.code)}</span>
            <span>${s.location ? esc(s.location) : '<i class="dash">—</i>'}</span>
      <span>${s.latitude == null ? '<i class="dash">—</i>' : fmtLat(s.latitude)}</span>
      <span>${s.longitude == null ? '<i class="dash">—</i>' : fmtLon(s.longitude)}</span><span>${s.first_year ? yearsText(s) : '<i class="dash">—</i>'}</span>${H.admin && !s.sample ? `<span class="act"><button type="button" class="row-edit" data-edit="${esc(s.id)}" title="Edit sensor / hapus data (administrator)" aria-label="Edit sensor ${esc(s.name || s.code)}">${PENCIL}</button></span>` : ''}</div>`).join('');
  }
  $('#sensorRows').addEventListener('click', e => {
    const ed = e.target.closest('[data-edit]');
    if (ed) { e.stopPropagation(); select(ed.dataset.edit, { popup: false }); if (window.PyranoAdminEdit) window.PyranoAdminEdit.open(byId(ed.dataset.edit)); return; }
    const r = e.target.closest('.tr'); if (r) select(r.dataset.id, { popup: false });
  });
  $('#sensorRows').addEventListener('dblclick', e => { if (e.target.closest('[data-edit]')) return; const r = e.target.closest('.tr'); if (r) open(r.dataset.id); });
  $('#sensorRows').addEventListener('keydown', e => { if (e.target.closest('[data-edit]')) return; const r = e.target.closest('.tr'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (e.key === 'Enter') open(r.dataset.id); else select(r.dataset.id); } });
  $('#sensorSearch').addEventListener('input', renderTable);
  const byId = id => H.list.find(s => String(s.id) === String(id));

  /* ---------- pilih sensor ---------- */
  function select(id, opt) {
    const s = byId(id); if (!s) return;
    H.selected = s.id;
    $$('#sensorRows .tr').forEach(r => r.classList.toggle('is-selected', r.dataset.id === String(s.id)));   // tanpa gambar ulang agar klik ganda tetap terbaca
    const row = $(`#sensorRows .tr[data-id="${CSS.escape(String(s.id))}"]`); if (row) row.scrollIntoView({ block: 'nearest' });
    H.markers.forEach((m, k) => { m.el.classList.toggle('is-selected', k === s.id); if (k !== s.id) m.popup.remove(); });
    const mk = H.markers.get(s.id), mm = mainMap();
    const quiet = opt && opt.popup === false;
    if (mk && mm) { if (!quiet) mk.popup.setLngLat([s.longitude, s.latitude]).addTo(mm); if (!opt || opt.fly !== false) mm.flyTo({ center: [s.longitude, s.latitude], zoom: Math.max(mm.getZoom(), 6), speed: .9 }); }
    pinOn('detail', s, 12);
  }
  function pinOn(which, s, zoom) {
    const map = which === 'detail' ? detailMap() : miniMap(); if (!map) return;
    const box = map.getContainer().parentElement, key = '_pin_' + which;
    if (H[key]) { H[key].remove(); H[key] = null; }
    if (hasXY(s)) {
      H[key] = new maplibregl.Marker({ element: pinEl(), anchor: 'bottom' }).setLngLat([s.longitude, s.latitude]).addTo(map);
      map.resize(); map.flyTo({ center: [s.longitude, s.latitude], zoom, speed: 1.1 }); veil(box, '');
    } else { resetView(map); veil(box, which === 'detail' ? VEIL_PICK : 'Koordinat sensor ini belum diinput'); }
  }
  function open(id) { const s = byId(id); if (!s) return; H.selected = s.id; if (H.onOpen) H.onOpen(s); }

  /* ---------- halaman ---------- */
  function show(view) {
    H.view = view; document.body.classList.toggle('is-home', view === 'home');
    $('#viewHome').hidden = view !== 'home'; $('#viewAnalysis').hidden = view !== 'analysis';
    $$('.side-btn[data-nav]').forEach(b => b.classList.toggle('is-active', b.dataset.nav === view));
    $('#exportMenu').dataset.view = view;
    window.dispatchEvent(new Event('resize'));
    setTimeout(() => { Object.values(H.maps).forEach(m => m && m.resize()); window.dispatchEvent(new Event('resize')); }, 60);
    window.scrollTo({ top: 0 });
  }
  $$('.side-btn[data-nav]').forEach(b => b.addEventListener('click', () => {
    const n = b.dataset.nav;
    if (n === 'home') show('home');
    else if (n === 'collection') {
      if (window.PyranoPreview) window.PyranoPreview.open();
      else { show('home'); setTimeout(() => $('#collection').scrollIntoView({ behavior: 'smooth', block: 'start' }), 80); }
    }
    else { const s = byId(H.selected) || H.list[0]; if (s) open(s.id); else if (App.toast) App.toast('Belum ada sensor untuk dianalisis.'); }
  }));
  $('.brand').addEventListener('click', e => { e.preventDefault(); show('home'); });

  /* pindah sensor cepat dari halaman analisis */
  $('#sensorQuick').addEventListener('change', e => {
    const v = e.target.value.trim().toLowerCase(), s = H.list.find(x => String(x.name || x.code).toLowerCase() === v);
    if (s) { e.target.value = ''; open(s.id); }
  });

  /* ekspor daftar sensor */
  $('#exSensors').addEventListener('click', () => {
    $('#exportMenu').hidden = true; $('#exportBtn').setAttribute('aria-expanded', 'false');
    const q = v => (v == null ? '' : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : v);
    const rows = [['No', 'Sensor Name', 'Latitude', 'Longitude', 'First Year', 'Last Year', 'Hourly Rows'],
      ...H.list.map((s, i) => [i + 1, s.name || s.code, s.latitude, s.longitude, s.first_year, s.last_year, s.hours])];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'IESR_Pyranometer_sensors.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  });

  window.PyranoHome = {
    show, select, open, byId, view: () => H.view, selectedId: () => H.selected,
    onOpen: fn => { H.onOpen = fn; },
    setAdmin(v) { v = !!v; if (v === H.admin) return; H.admin = v; $('.tbl').classList.toggle('is-admin', v); renderTable(); },
    sensors: () => H.list, maps: () => H.maps,
    setSensors(list, opts) {
      H.list = list || [];
      if (H.selected != null && !byId(H.selected)) H.selected = null;
      $('#sensorList').innerHTML = H.list.map(s => `<option value="${esc(s.name || s.code)}"></option>`).join('');
      renderTable(); drawMarkers();
      if (!H.list.length) veil($('#mapDetail').parentElement, VEIL_PICK);
      if (!H.selected && H.list.length && !(opts && opts.noSelect)) select(H.list[0].id, { fly: false, popup: false });
      else if (H.selected != null) select(H.selected, { fly: false, popup: false });
    },
    setMini(s) { if (s) { show('analysis'); pinOn('mini', s, 12); } },
    notice(text) { note($('#mapMain').parentElement, text); }
  };
  mainMap(); detailMap();
  show('home');
})();
