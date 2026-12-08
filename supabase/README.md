# Setup Supabase — Data Pyranometer IESR

Urutan kerja (centang satu per satu):

- [ ] **0. Persetujuan**: penyimpanan data sensor di cloud disetujui (Mas Cahya / kebijakan IESR). Tentukan akun organisasi IESR (bukan akun pribadi), daftar pengguna, dan perannya.
- [ ] **1. Buat project**: supabase.com → New organization → New project. Region: *Southeast Asia (Singapore)*. Buat database password yang kuat dan simpan di password manager. Plan: Free untuk pilot.
- [ ] **2. Pasang skema**: SQL Editor → New query → tempel isi `schema.sql` → Run. Cek Table Editor: ada 5 tabel (profiles, sensors, source_files, pyranometer_raw, pyranometer_hourly) dan RLS aktif.
  - Jika Anda **sudah pernah menjalankan `schema.sql` versi pertama**, jalankan juga `update_01_status_upload.sql` (sekali saja, aman diulang). Proyek baru tidak perlu karena `schema.sql` terbaru sudah memuatnya.
  - **Wajib untuk tampilan baru (beranda + viewer tanpa login):** jalankan `update_02_public_viewer.sql` (sekali, aman diulang). Isinya membuka *baca-saja* untuk pengunjung pada daftar sensor dan ringkasan per jam. Data mentah, daftar file, dan profil tetap tertutup. Proyek baru tidak perlu karena `schema.sql` terbaru sudah memuatnya.
  - **Untuk tombol Edit/Hapus data (admin):** jalankan juga `update_03_admin_edit.sql` (sekali, aman diulang). Penghapusan dilakukan bertahap supaya tidak kena statement timeout.
- [ ] **3. Matikan pendaftaran bebas**: Authentication → Sign In / Providers → matikan "Allow new users to sign up". (Nama menu bisa sedikit berbeda.)
- [ ] **4. Buat akun**: Authentication → Users → Add user → Create new user (isi email + password, centang auto confirm). Lalu di SQL Editor atur peran:
  ```sql
  update public.profiles set role = 'admin'    where email = 'email-admin@iesr.or.id';
  update public.profiles set role = 'uploader' where email = 'email-uploader@iesr.or.id';
  -- akun lain otomatis 'viewer'
  ```
- [ ] **5. Ambil kunci**: tombol *Connect* atau Project Settings → API Keys. Catat **Project URL** dan **Publishable key** (`sb_publishable_...`). Jangan pernah memakai *secret key* / *service_role* di dashboard, dan jangan membagikan database password.
- [x] **6. Integrasi dashboard**: URL + publishable key sudah ada di `js/config.js`; login, simpan unggahan, dan baca data dari database sudah tersambung (`js/cloud.js`).
- [ ] **7. Uji penerimaan**: unggah 9 file Kevin_Toba lewat akun uploader → Annual harus menunjukkan Average 114.15, Min 94.54, Max 139.64, Sum 1027.36; April: 3.89 / 1.55 / 5.98 / 116.83. Login sebagai viewer: tombol upload tidak boleh aktif dan penulisan data harus ditolak.
- [ ] **8. Operasional**: Free plan tidak punya backup otomatis dan project dijeda setelah 1 minggu tanpa aktivitas, jadi ekspor data berkala atau pakai plan Pro. Pantau ukuran database di Settings → Usage.

Catatan ukuran: 361.217 baris data per-menit (9 bulan) memakai sekitar 48 MB (termasuk indeks), jadi sekitar 70 MB per sensor per tahun untuk data mentah. Tabel ringkasan per jam hanya beberapa ratus KB.

Peran:

| Peran | Lihat dashboard | Unggah | Hapus / kelola |
|---|---|---|---|
| viewer | ya | tidak | tidak |
| uploader | ya (+ data mentah) | ya | tidak |
| admin | ya | ya | ya |

## Peta (MapLibre + Mapbox)
Token ada di `js/config.js` (`MAP_CONFIG.mapboxToken`). Token publik (`pk.…`) aman di sisi klien, tetapi **batasi URL-nya** di akun Mapbox (Tokens → URL restrictions) hanya untuk alamat dashboard ini. Bila token dikosongkan, peta memakai OpenFreeMap (gratis, tanpa token).
