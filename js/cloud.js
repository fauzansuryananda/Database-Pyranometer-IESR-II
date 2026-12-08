/* Supabase — mode viewer (tanpa login) secara default; login administrator hanya untuk memperbarui database.
   Akses sebenarnya dijaga aturan RLS di database (supabase/schema.sql); kode ini hanya mengatur tampilan. */
(function () {
  'use strict';
  const App = window.PyranoApp, Home = window.PyranoHome, CFG = window.SUPABASE_CONFIG || {};
  const $ = s => document.querySelector(s);
  if (!App || !Home) return;

  const ROLE_LABEL = { admin: 'Administrator', uploader: 'Uploader', viewer: 'Viewer' };
  const ready = !!(window.supabase && window.supabase.createClient && CFG.url && CFG.publishableKey);
  const S = { sb: null, user: null, role: null, sensors: [], sensor: null, year: null, afterLogin: null };
  const USER_ICON = $('#userAvatar').innerHTML;
  const pad2 = n => String(n).padStart(2, '0');
  const iso = t => { const d = new Date(t); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}T${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`; };
  const errText = e => {
    const m = (e && (e.message || e.error_description || e.msg)) || String(e);
    if (/Invalid login credentials/i.test(m)) return 'Email atau password salah.';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Tidak bisa terhubung ke Supabase. Periksa koneksi internet.';
    if (/row-level security|42501|permission denied/i.test(m)) return 'Akun ini tidak punya izin untuk tindakan tersebut.';
    if (/get_sensor_overview|schema cache|Could not find the function/i.test(m)) return 'Database belum diperbarui: jalankan supabase/update_02_public_viewer.sql.';
    return m;
  };
  const canUpload = () => !!S.user && (S.role === 'uploader' || S.role === 'admin');
  const isAdmin = () => !!S.user && S.role === 'admin';
  const SAMPLE = { id: 'sample', code: 'Kevin_Toba', name: 'Kevin_Toba (contoh)', latitude: null, longitude: null, first_year: 2023, last_year: 2023, hours: 0, sample: true };

  /* ---------- akun ---------- */
  function paintUser() {
    const u = S.user, btn = $('#btnUser');
    $('#userAvatar').innerHTML = u ? '' : USER_ICON;
    if (u) $('#userAvatar').textContent = (u.email || '?')[0];
    btn.classList.toggle('is-in', !!u);
    $('#userName').textContent = u ? u.email : 'Viewer';
    $('#userRole').textContent = u ? (ROLE_LABEL[S.role] || S.role) : 'belum masuk · hanya melihat';
    $('#btnLogout').hidden = !u;
    if (Home.setAdmin) Home.setAdmin(isAdmin());          // kolom edit di tabel sensor hanya untuk administrator
    const tip = u ? `${u.email} (${ROLE_LABEL[S.role] || S.role})` : 'Masuk sebagai administrator';
    btn.title = $('#sideUser').title = tip;
  }
  const modal = $('#loginModal'), form = $('#loginForm'), msg = $('#loginMsg');
  function openLogin(after, text) {
    S.afterLogin = after || null;
    msg.hidden = !text; msg.textContent = text || ''; modal.hidden = false;
    setTimeout(() => $('#loginEmail').focus(), 40);
  }
  const closeLogin = () => { modal.hidden = true; S.afterLogin = null; };
  $('#loginClose').addEventListener('click', closeLogin);
  modal.addEventListener('mousedown', e => { if (e.target === modal) closeLogin(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !modal.hidden) closeLogin(); });
  $('#loginEye').addEventListener('click', e => {
    const i = $('#loginPass'), show = i.type === 'password';
    i.type = show ? 'text' : 'password'; e.currentTarget.classList.toggle('off', show);
    e.currentTarget.setAttribute('aria-label', show ? 'Sembunyikan password' : 'Tampilkan password');
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!ready) { msg.hidden = false; msg.textContent = 'Konfigurasi Supabase tidak lengkap (js/config.js).'; return; }
    const go = $('#loginGo'); go.disabled = true; go.textContent = 'Memproses…'; msg.hidden = true;
    try {
      const { data, error } = await S.sb.auth.signInWithPassword({ email: $('#loginEmail').value.trim(), password: $('#loginPass').value });
      if (error) throw error;
      $('#loginPass').value = '';
      const after = S.afterLogin; modal.hidden = true; S.afterLogin = null;
      await onSignedIn(data.user);
      if (after) after();
    } catch (err) { msg.hidden = false; msg.textContent = errText(err); }
    go.disabled = false; go.textContent = 'Login';
  });
  async function onSignedIn(user) {
    S.user = user;
    try { const { data } = await S.sb.from('profiles').select('role').eq('id', user.id).maybeSingle(); S.role = (data && data.role) || 'viewer'; }
    catch (e) { S.role = 'viewer'; }
    paintUser(); App.toast(`Masuk sebagai ${ROLE_LABEL[S.role] || S.role}`);
  }
  const userMenu = $('#userMenu');
  function toggleUser(e) {
    e.stopPropagation();
    if (!S.user) { openLogin(); return; }
    userMenu.hidden = !userMenu.hidden; $('#btnUser').setAttribute('aria-expanded', String(!userMenu.hidden));
  }
  $('#btnUser').addEventListener('click', toggleUser); $('#sideUser').addEventListener('click', toggleUser);
  document.addEventListener('click', () => { userMenu.hidden = true; $('#btnUser').setAttribute('aria-expanded', 'false'); });
  userMenu.addEventListener('click', e => e.stopPropagation());
  $('#btnLogout').addEventListener('click', async () => {
    userMenu.hidden = true;
    try { await S.sb.auth.signOut(); } catch (e) { /* tetap keluar di tampilan */ }
    S.user = null; S.role = null; paintUser(); App.toast('Anda keluar. Tampilan kembali ke mode viewer.');
  });

  /* tombol upload: wajib login dulu */
  function requestUpload() {
    if (!window.PyranoUpload) return;
    if (!S.user) { openLogin(() => requestUpload()); return; }
    if (!canUpload()) { App.toast('Akun ini hanya viewer, tidak boleh memperbarui database.'); return; }
    window.PyranoUpload.open();
  }
  $('#upOpen').addEventListener('click', requestUpload); $('#sideUpload').addEventListener('click', requestUpload);

  /* ---------- data sensor ---------- */
  async function loadOverview() {
    let list = [], note = '';
    if (!ready) note = 'Supabase belum dikonfigurasi — menampilkan data contoh.';
    else {
      const { data, error } = await S.sb.rpc('get_sensor_overview');
      if (error) { note = errText(error); } else list = data || [];
      if (!error && !list.length) note = 'Database belum berisi sensor. Login administrator untuk menambahkan data.';
    }
    S.sensors = list;
    Home.setSensors(list.length ? list : [SAMPLE]);
    if (note) App.toast(note);
    return list;
  }
  async function openSensor(s, opts) {
    opts = opts || {};
    try {
      if (s.sample) {
        App.reset(s.name);
        fillYears([2023], 2023); S.sensor = s; S.year = 2023;
      } else {
        const { data: ys, error: e1 } = await S.sb.rpc('get_years', { p_sensor: s.id });
        if (e1) throw e1;
        const years = (ys || []).slice().sort((a, b) => b - a);
        if (!years.length) { App.toast(`Sensor "${s.name}" belum punya data. Login administrator untuk mengunggah.`); S.sensor = s; Home.show('home'); return; }
        const same = S.sensor && S.sensor.id === s.id;
        const year = years.includes(+opts.year) ? +opts.year : (same && years.includes(S.year) ? S.year : years[0]);
        S.sensor = s; await loadYear(year, years);
      }
      Home.setMini(s);
    } catch (err) { App.toast('Gagal memuat data: ' + errText(err)); }
  }
  function fillYears(years, sel) {
    const el = $('#selYear'); el.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join(''); el.value = sel;
  }
  async function loadYear(year, years) {
    const s = S.sensor;
    if (years) fillYears(years, year);
    const { data, error } = await S.sb.rpc('get_dashboard_data', { p_sensor: s.id, p_year: year });
    if (error) throw error;
    if (!data || !data.length) { App.toast('Tidak ada data untuk tahun ' + year); return; }
    S.year = year; $('#selYear').value = year;
    App.apply({ sensor: s.code, year, cols: ['month', 'day', 'hour', 'kwh', 'wm2', 'n'], rows: data }, s.name || s.code,
      `Supabase · ${s.code} · ${year}`, { lat: s.latitude, lon: s.longitude, silent: true });
  }
  $('#selYear').addEventListener('change', async e => {
    if (!S.sensor || S.sensor.sample) return;
    try { await loadYear(+e.target.value); } catch (err) { App.toast(errText(err)); }
  });
  Home.onOpen(s => openSensor(s));

  /* ---------- simpan unggahan ---------- */
  async function allFiles(sid) {
    const out = []; let from = 0;
    for (;;) {
      const { data, error } = await S.sb.from('source_files').select('id,source_path,status').eq('sensor_id', sid).range(from, from + 999);
      if (error) throw error;
      out.push(...data); if (data.length < 1000) break; from += 1000;
    }
    return out;
  }
  async function withRetry(fn) {
    let last;
    for (let a = 1; a <= 3; a++) {
      const { error } = await fn();
      if (!error) return;
      last = error;
      if (/row-level security|42501|permission denied|violates|invalid/i.test(error.message || '')) break;
      await new Promise(r => setTimeout(r, 700 * a));
    }
    throw last;
  }
  /* --- ringkasan per jam dihitung per bulan (bukan sekali untuk seluruh rentang) supaya tidak kena statement timeout --- */
  const monthKey = t => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
  function addMonths(set, ts) {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < ts.length; i++) { if (ts[i] < lo) lo = ts[i]; if (ts[i] > hi) hi = ts[i]; }
    if (lo === Infinity) return;
    for (let k = monthKey(lo), e = monthKey(hi); k <= e; k++) set.add(k);
  }
  const isTimeout = e => /57014|statement timeout/i.test(((e && e.code) || '') + ' ' + ((e && e.message) || ''));
  // hitung satu jendela waktu; bila timeout, dibelah dua (sampai sehari) dan dicoba lagi
  async function refreshWindow(sid, a, b) {
    const { error } = await S.sb.rpc('refresh_hourly', { p_sensor: sid, p_from: iso(a), p_to: iso(b) });
    if (!error) return;
    if (!isTimeout(error) || b - a < 864e5) throw error;
    const mid = Math.floor((a + (b - a) / 2) / 36e5) * 36e5;       // batas jam penuh
    await refreshWindow(sid, a, mid - 1000);
    await refreshWindow(sid, mid, b);
  }
  async function hasHourly(sid, k) {
    const y = Math.floor(k / 12), m = k % 12;
    const { count, error } = await S.sb.from('pyranometer_hourly').select('sensor_id', { count: 'exact', head: true })
      .eq('sensor_id', sid).gte('hour_start', iso(Date.UTC(y, m, 1))).lt('hour_start', iso(Date.UTC(y, m + 1, 1)));
    if (error) throw error;
    return (count || 0) > 0;
  }

  // files: [{name, path, ts[], w[]}] — ts = ms UTC "jam dinding"
  async function saveFiles(files, opt) {
    const sid = opt.sensorId, res = { saved: [], skipped: [], failed: [] }, CH = 5000;
    const total = files.reduce((a, f) => a + f.ts.length, 0); let done = 0;
    const existing = new Map((await allFiles(sid)).map(f => [f.source_path, f]));
    const overwrite = !!opt.overwrite && isAdmin();
    let minT = Infinity, maxT = -Infinity;
    const saveM = new Set(), skipM = new Set();
    for (let i = 0; i < files.length; i++) {
      const f = files[i], path = f.path || f.name, n = f.ts.length;
      const progress = txt => opt.onProgress && opt.onProgress(done / Math.max(1, total), `${txt} (${i + 1}/${files.length})`);
      const old = existing.get(path);
      if (old) {
        if (old.status === 'done' && !overwrite) { res.skipped.push({ path, reason: 'sudah ada di database' }); addMonths(skipM, f.ts); done += n; continue; }
        const { data: del, error: ed } = await S.sb.from('source_files').delete().eq('id', old.id).select('id');
        if (ed || !del || !del.length) { res.failed.push({ path, error: 'tidak bisa menimpa file lama (izin)' }); done += n; continue; }
      }
      let fid = null;
      try {
        progress('Menyimpan ' + path);
        const { data: row, error: ef } = await S.sb.from('source_files').insert({ sensor_id: sid, source_path: path, file_name: f.name, row_count: n }).select('id').single();
        if (ef) throw ef;
        fid = row.id;
        for (let s = 0; s < n; s += CH) {
          const part = [];
          for (let k = s; k < Math.min(s + CH, n); k++) part.push({ sensor_id: sid, file_id: fid, recorded_at: iso(f.ts[k]), irradiance_wm2: f.w[k] });
          await withRetry(() => S.sb.from('pyranometer_raw').insert(part));
          done += part.length; progress('Menyimpan ' + path);
        }
        const { error: efin } = await S.sb.rpc('finish_file', { p_file: fid });
        if (efin) throw efin;
        res.saved.push({ path, rows: n });
        for (let k = 0; k < n; k++) { if (f.ts[k] < minT) minT = f.ts[k]; if (f.ts[k] > maxT) maxT = f.ts[k]; }
        addMonths(saveM, f.ts);
      } catch (err) {
        if (fid != null) { try { await S.sb.from('source_files').delete().eq('id', fid); } catch (e2) { /* biarkan */ } }
        res.failed.push({ path, error: errText(err) });
        done += n;
      }
    }
    // Hitung ringkasan per jam bulan demi bulan. File yang dilewati ("sudah ada") ikut diperiksa:
    // bila bulannya belum punya ringkasan (mis. upload sebelumnya gagal di tahap ini), dihitung sekarang.
    if (res.saved.length || res.skipped.length) {
      try {
        const todo = new Set(saveM);
        for (const k of skipM) if (!saveM.has(k) && !(await hasHourly(sid, k))) { todo.add(k); res.healed = (res.healed || 0) + 1; }
        const keys = [...todo].sort((a, b) => a - b);
        for (let i = 0; i < keys.length; i++) {
          const y = Math.floor(keys[i] / 12), m = keys[i] % 12;
          opt.onProgress && opt.onProgress(1, `Menghitung ringkasan per jam… (bulan ${i + 1}/${keys.length})`);
          await refreshWindow(sid, Date.UTC(y, m, 1), Date.UTC(y, m + 1, 1) - 1000);
        }
        if (keys.length) res.year = res.saved.length ? new Date(minT).getUTCFullYear() : Math.floor(keys[0] / 12);
      } catch (err) { res.refreshError = errText(err); }
    }
    return res;
  }
  async function createSensor(name, lat, lon) {
    const { data, error } = await S.sb.from('sensors').insert({ code: name, name, latitude: lat, longitude: lon }).select().single();
    if (error) throw new Error(/duplicate|unique/i.test(error.message) ? `Sensor "${name}" sudah ada.` : errText(error));
    return data;
  }
  async function updateCoords(id, lat, lon) {
    const { data, error } = await S.sb.from('sensors').update({ latitude: lat, longitude: lon }).eq('id', id).select().single();
    if (error) throw new Error(errText(error));
    return data;
  }
  // ---- khusus administrator: ubah sensor & hapus data (RLS + fungsi SQL tetap jadi penjaga sebenarnya) ----
  async function updateSensor(id, patch) {
    if (!isAdmin()) throw new Error('Hanya administrator yang boleh mengedit sensor.');
    const { data, error } = await S.sb.from('sensors').update(patch).eq('id', id).select().single();
    if (error) throw error;
    return data;
  }
  // hapus bertahap supaya tidak kena statement timeout; year null = semua tahun
  async function purgeSensor(sid, opt) {
    if (!isAdmin()) throw new Error('Hanya administrator yang boleh menghapus data.');
    opt = opt || {};
    let limit = 10000, total = 0;
    for (let i = 0; i < 5000; i++) {
      const { data, error } = await S.sb.rpc('admin_purge_sensor', { p_sensor: sid, p_year: opt.year == null ? null : opt.year, p_drop_sensor: !!opt.dropSensor, p_limit: limit });
      if (error) {
        if (/57014|statement timeout/i.test((error.code || '') + ' ' + (error.message || '')) && limit > 1000) { limit = Math.max(1000, limit >> 1); continue; }
        throw error;
      }
      total += (data && data.deleted) || 0;
      if (opt.onProgress) opt.onProgress(total);
      if (!data || data.done) return total;
    }
    throw new Error('Penghapusan belum selesai; jalankan lagi untuk melanjutkan.');
  }
  // muat ulang daftar sensor tanpa berpindah halaman
  async function refresh(opts) {
    opts = opts || {};
    await loadOverview();
    S.sensor = S.sensor ? (S.sensors.find(x => x.id === S.sensor.id) || null) : null;
    if (opts.sensorId != null && S.sensors.some(x => x.id === opts.sensorId)) Home.select(opts.sensorId, { fly: false, popup: false });
  }
  async function reload(opts) {
    opts = opts || {};
    await loadOverview();
    const s = S.sensors.find(x => x.id === opts.sensorId) || S.sensors[0];
    if (s) { Home.select(s.id, { fly: false }); await openSensor(s, { year: opts.year }); }
  }

  // pembaca ringan untuk preview tabel (hanya ringkasan per jam, sama seperti halaman analisis)
  async function previewYears(sid) {
    const { data, error } = await S.sb.rpc('get_years', { p_sensor: sid });
    if (error) throw error;
    return (data || []).slice().sort((a, b) => b - a);
  }
  async function previewRows(sid, year) {
    const { data, error } = await S.sb.rpc('get_dashboard_data', { p_sensor: sid, p_year: year });
    if (error) throw error;
    return data || [];
  }

  window.PyranoCloud = {
    previewYears, previewRows, updateSensor, purgeSensor, refresh,
    active: () => !!S.user, canUpload, isAdmin,
    sensors: () => S.sensors, currentSensorId: () => (S.sensor && !S.sensor.sample ? S.sensor.id : (S.sensors[0] && S.sensors[0].id)),
    currentSensor: () => S.sensor, saveFiles, createSensor, updateCoords, reload, errText, requestUpload
  };

  /* ---------- mulai ---------- */
  paintUser();
  (async function init() {
    try {
      if (ready) {
        S.sb = window.supabase.createClient(CFG.url, CFG.publishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
        const { data } = await S.sb.auth.getSession();
        if (data && data.session) await onSignedIn(data.session.user);
      }
    } catch (err) { /* lanjut sebagai viewer */ }
    await loadOverview();
  })();
})();
