/* Pengaturan sensor — ubah di sini, tidak perlu menyentuh app.js */
window.SENSOR_CONFIG = {
  name: "Kevin_Toba",
  // Koordinat tidak ada di file Excel. Isi dengan angka desimal, contoh: latitude: 2.6845, longitude: 98.8756
  latitude: null,
  longitude: null,
  source: "Kevin_Toba_2023.xlsx"
};

/* Koneksi Supabase (database). Kunci "publishable" memang dirancang publik — keamanan dijaga aturan akses (RLS) di database.
   JANGAN PERNAH menaruh secret key / service_role di file ini. */
window.SUPABASE_CONFIG = {
  url: "https://tzvqwrkmyiljumhggqpm.supabase.co",
  publishableKey: "sb_publishable_9x_InpTfMAwLwQrnnQBizQ_3COt0kNN",
  sensorCode: "Kevin_Toba"          // sensor yang dibuka pertama kali
};

/* Peta (MapLibre GL JS + tile raster Mapbox Static Tiles API).
   mapboxToken = "Default public token" (diawali pk.) dari akun Mapbox — token publik, aman ditaruh di sini,
   TETAPI batasi di akun Mapbox (Tokens > URL restrictions) hanya untuk alamat dashboard ini agar tidak disalahgunakan.
   mapboxStyle: streets-v12 | outdoors-v12 | light-v11 | satellite-streets-v12
   Jika token dikosongkan, peta otomatis memakai OpenFreeMap (gratis, tanpa token). */
window.MAP_CONFIG = {
  mapboxToken: "pk.eyJ1IjoiZmF1emFuc3VyeWFuYW5kYSIsImEiOiJjbXV3M3U3cDUwbWF2MnlzOHNudTZwcG9hIn0.H_k4XHxJVjfzegv-F2JiEg",
  mapboxStyle: "satellite-streets-v12",                    // peta sebaran nasional (terang / jalan standar)
  mapboxStylePreview: "satellite-streets-v12"    // peta pratinjau lokasi sensor (citra satelit + jalan)
};

/* Permintaan export data (mode viewer) dikirim ke email admin lewat Formspree (https://formspree.io).
   Cara: daftar di formspree.io -> New Form -> isi email penerima (email admin) -> salin "Form endpoint",
   bentuknya https://formspree.io/f/xxxxxxxx , lalu tempel di bawah. Sangat disarankan juga mengaktifkan
   "Restrict to domain" di pengaturan form Formspree agar hanya dashboard Anda yang bisa mengirim. */
window.EXPORT_REQUEST = {
  endpoint: "https://formspree.io/f/mzegbwop",          // contoh: "https://formspree.io/f/abcdwxyz"
  adminLabel: "Admin IESR"
};
