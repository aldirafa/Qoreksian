# Catatan rilis

Setiap versi punya bagian `## [versi]`. Isinya tampil di halaman rilis GitHub dan di app saat ada update, jadi tulis untuk guru: apa yang baru dan apa yang perlu diperhatikan.

## [Belum dirilis]

## [0.2.0-beta.1] - 2026-12

Versi beta pertama untuk diuji guru.

**Baru**

- **Update otomatis.** App mengecek versi baru saat dibuka. Kalau ada, muncul tombol **Pasang dan mulai ulang**; tidak ada yang terpasang tanpa Anda klik, dan tidak saat AI sedang bekerja. Bisa juga dicek manual di Beranda.
- **Menilai satu kelas** dari Excel/CSV, file per siswa (Word, PDF, teks), atau foto tulisan tangan. Antrian bisa ditinggal, dijeda, dan dilanjutkan.
- **Membaca tulisan tangan** dengan AI di laptop, lalu Anda cek transkripnya sebelum dinilai.
- **AI online (opsional)** dengan API key sendiri: hanya untuk membaca foto, atau sekalian menilai. Bawaannya tetap semua di laptop.
- **Rubrik**: upload dari Word/Excel/PDF, template umum, draf dari AI, simpan dan pakai lagi, ekspor ke Excel atau teks.
- **Kalibrasi** dari nilai yang sudah Anda periksa, dan statistik ketelitian AI (angka saja, disimpan di laptop).
- **Ekspor** rekap Excel dan PDF masukan per siswa atau gabungan.
- Panduan awal saat pertama dibuka.

**Perlu diketahui**

- Nilai dari AI selalu usulan. Anda yang memutuskan nilai akhir.
- Di Windows, installer sekarang hanya `.exe`. Kalau sebelumnya memasang dari `.msi`, hapus dulu versi lama lewat Settings → Apps sebelum memasang yang ini.
- Update otomatis di Linux hanya untuk `.AppImage`. Pengguna `.deb`/`.rpm` memasang versi baru secara manual.
