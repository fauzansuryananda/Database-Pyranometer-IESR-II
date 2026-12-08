Data Pyranometer IESR — cara pakai
1. Ekstrak folder, lalu buka index.html di browser (Chrome/Edge/Firefox). Tidak perlu server/internet.
2. Koordinat sensor: isi latitude & longitude di js/config.js.
3. Ganti data: jalankan  python build_data.py Kevin_Toba_2023.xlsx  (butuh pandas, openpyxl) untuk membuat ulang js/data.js.

Struktur: index.html · css/style.css · js/app.js · js/config.js · js/data.js · images/logo.png

Logo: taruh file logo perusahaan di folder images/ dengan nama logo.png (menggantikan file yang ada). Jika file tidak ada, logo disembunyikan otomatis.
Font: Raleway (disertakan di folder fonts/, tetap jalan offline).

----------------------------------------------------------------------
Permintaan Export Data (mode viewer)
----------------------------------------------------------------------
Viewer (belum login / akun viewer) tidak mengunduh langsung. Tombol "Export Data" dan ikon unduh di kartu grafik
membuka formulir permintaan yang dikirim ke email admin lewat Formspree. Uploader/admin yang sudah login tetap
mengunduh langsung.

Mengaktifkan pengiriman:
 1. Daftar di https://formspree.io  ->  New Form  ->  isi email penerima (email admin).
 2. Salin "Form endpoint" (bentuk: https://formspree.io/f/xxxxxxxx).
 3. Tempel di js/config.js pada EXPORT_REQUEST.endpoint.
 4. Di pengaturan form Formspree, aktifkan "Restrict to domain" (alamat dashboard Anda) agar tidak disalahgunakan.
Paket gratis Formspree dibatasi jumlah kiriman per bulan; cek halaman harga Formspree untuk angka terbarunya.

Peta: js/config.js -> MAP_CONFIG (mapboxToken, mapboxStyle untuk peta sebaran, mapboxStylePreview untuk pratinjau satelit).
Font: Inter (folder fonts/). Warna dan ukuran: variabel di bagian atas css/style.css.
