/* Edit sensor (nama, koordinat) dan hapus data per tahun / semua — khusus administrator.
   Tombol pensil muncul di tabel sensor hanya saat login sebagai admin. Penjaga sebenarnya tetap RLS + fungsi SQL
   admin_purge_sensor (supabase/update_03_admin_edit.sql); kode ini hanya mengatur tampilan. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const Home = window.PyranoHome, App = window.PyranoApp || {};
  if (!Home) return;

  const modal = $('#edModal'), selYear = $('#edYear');
  const E = { sensor: null, busy: false };
  const cloud = () => window.PyranoCloud;
  const label = s => (s && (s.name || s.code)) || '';

  function friendly(err) {
    const m = (err && (err.message || err.error_description)) || String(err);
    if (/admin_purge_sensor|Could not find the function|schema cache/i.test(m)) return 'Database belum diperbarui: jalankan supabase/update_03_admin_edit.sql di SQL Editor Supabase.';
    return cloud() && cloud().errText ? cloud().errText(err) : m;
  }
  function msg(text) { const el = $('#edMsg'); el.hidden = !text; el.textContent = text || ''; }
  function prog(text) { const el = $('#edProg'); el.hidden = !text; el.textContent = text || ''; }
  function parseCoord(v, min, max, name) {
    v = String(v || '').trim().replace(',', '.');
    if (v === '') return null;
    const n = Number(v);
    if (!isFinite(n) || n < min || n > max) throw new Error(`${name} harus berupa angka ${min} sampai ${max}`);
    return n;
  }
  const same = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 1e-9);

  function setBusy(b) {
    E.busy = b;
    ['#edSave', '#edDelAsk', '#edDelGo', '#edName', '#edLocation', '#edLat', '#edLon', '#edYear', '#edDrop', '#edConfirmInput', '#edClose'].forEach(i => { const el = $(i); if (el) el.disabled = b; });
    if (!b) syncConfirm();
  }

  function syncDrop() {
    const all = selYear.value === '';
    $('#edDropWrap').hidden = !all;
    if (!all) $('#edDrop').checked = false;
  }
  function syncConfirm() {
    $('#edDelGo').disabled = E.busy || $('#edConfirmInput').value.trim().toLowerCase() !== label(E.sensor).trim().toLowerCase();
  }
  function resetConfirm() { $('#edConfirm').hidden = true; $('#edConfirmInput').value = ''; $('#edDelGo').disabled = true; prog(''); }

  async function open(s) {
    if (!s || s.sample) return;
    if (!cloud() || !cloud().isAdmin()) { if (App.toast) App.toast('Hanya administrator yang boleh mengedit sensor.'); return; }
    E.sensor = s; E.busy = false;
    $('#edTitle').textContent = 'Edit Sensor · ' + label(s);
    $('#edName').value = label(s);
    $('#edLocation').value = s.location || '';
    $('#edLat').value = s.latitude == null ? '' : s.latitude;
    $('#edLon').value = s.longitude == null ? '' : s.longitude;
    msg(''); resetConfirm(); $('#edDrop').checked = false;
    selYear.innerHTML = '<option value="">Semua tahun</option>'; syncDrop();
    setBusy(false);
    modal.hidden = false; $('#edName').focus();
    try {
      const years = await cloud().previewYears(s.id);
      if (E.sensor !== s) return;
      selYear.innerHTML = '<option value="">Semua tahun</option>' + years.map(y => `<option value="${y}">Tahun ${y}</option>`).join('');
      syncDrop();
    } catch (err) { /* tetap bisa dipakai: hanya opsi "Semua tahun" */ }
  }
  function close() { if (E.busy) return; modal.hidden = true; E.sensor = null; }

  /* ---------- simpan nama & koordinat ---------- */
  $('#edSave').addEventListener('click', async () => {
    const s = E.sensor; if (!s) return;
    let patch;
    try {
      const name = $('#edName').value.trim();
      const location = $('#edLocation').value.trim();
      if (!name) throw new Error('Nama sensor tidak boleh kosong.');
      const lat = parseCoord($('#edLat').value, -90, 90, 'Latitude'), lon = parseCoord($('#edLon').value, -180, 180, 'Longitude');
      if ((lat == null) !== (lon == null)) throw new Error('Isi latitude dan longitude bersamaan, atau kosongkan keduanya.');
      patch = {};
      if (name !== label(s)) patch.name = name;
      if (location !== (s.location || '')) patch.location = location || null;
      if (!same(lat, s.latitude)) patch.latitude = lat;
      if (!same(lon, s.longitude)) patch.longitude = lon;
    } catch (err) { msg(err.message); return; }
    if (!Object.keys(patch).length) { msg('Tidak ada perubahan untuk disimpan.'); return; }
    msg(''); setBusy(true); $('#edSave').textContent = 'Menyimpan…';
    try {
      await cloud().updateSensor(s.id, patch);
      await cloud().refresh({ sensorId: s.id });
      E.busy = false; close();
      if (App.toast) App.toast(`Sensor "${patch.name || label(s)}" diperbarui`);
    } catch (err) { msg('Gagal menyimpan: ' + friendly(err)); setBusy(false); }
    $('#edSave').textContent = 'Simpan perubahan';
  });

  /* ---------- hapus data ---------- */
  selYear.addEventListener('change', () => { syncDrop(); resetConfirm(); });
  $('#edDrop').addEventListener('change', resetConfirm);
  $('#edDelAsk').addEventListener('click', () => {
    const s = E.sensor; if (!s) return;
    const y = selYear.value, drop = $('#edDrop').checked;
    $('#edConfirmLbl').textContent = (drop ? `Sensor "${label(s)}" dan SEMUA datanya` : y ? `Data tahun ${y} sensor "${label(s)}"` : `Semua data sensor "${label(s)}"`)
      + ' akan dihapus permanen. Ketik nama sensor untuk konfirmasi:';
    $('#edConfirm').hidden = false; $('#edConfirmInput').value = ''; syncConfirm(); $('#edConfirmInput').focus();
  });
  $('#edConfirmInput').addEventListener('input', syncConfirm);
  $('#edDelGo').addEventListener('click', async () => {
    const s = E.sensor; if (!s || $('#edDelGo').disabled) return;
    const y = selYear.value ? +selYear.value : null, drop = $('#edDrop').checked && y == null;
    setBusy(true); msg(''); prog('Menghapus… 0 baris');
    try {
      const n = await cloud().purgeSensor(s.id, { year: y, dropSensor: drop, onProgress: t => prog(`Menghapus… ${t.toLocaleString('id-ID')} baris`) });
      await cloud().refresh(drop ? {} : { sensorId: s.id });
      E.busy = false; modal.hidden = true; E.sensor = null;
      if (App.toast) App.toast(drop ? `Sensor "${label(s)}" dihapus (${n.toLocaleString('id-ID')} baris data)` : `${y ? 'Data tahun ' + y : 'Semua data'} "${label(s)}" dihapus (${n.toLocaleString('id-ID')} baris)`);
    } catch (err) {
      prog(''); msg('Gagal menghapus: ' + friendly(err) + ' — sebagian data mungkin sudah terhapus; jalankan lagi untuk melanjutkan.');
      setBusy(false);
      try { await cloud().refresh({ sensorId: s.id }); } catch (e2) { /* abaikan */ }
    }
  });

  /* ---------- tutup ---------- */
  $('#edClose').addEventListener('click', close);
  modal.addEventListener('mousedown', e => { if (e.target === modal) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) close(); });

  window.PyranoAdminEdit = { open, close };
})();
