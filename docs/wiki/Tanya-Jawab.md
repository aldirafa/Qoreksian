# Tanya jawab

**Apakah jawaban siswa dikirim ke internet?**
Bawaannya tidak. Model AI berjalan di laptop Anda. Internet hanya dipakai saat download model (sekali). Mesin AI hanya bisa diakses dari laptop itu sendiri dan berjalan dalam mode offline.

Jawaban baru dikirim kalau Anda sendiri menyalakan [AI online](AI-Online), memasang API key, dan menyetujui penjelasan apa saja yang dikirim. Beranda selalu menunjukkan apakah AI online sedang aktif.

**Laptop saya lambat sekali. Ada cara lebih cepat?**
Pakai model **Ringan**, atau nyalakan [AI online](AI-Online) untuk membaca foto saja atau sekalian menilai. Baca dulu plus-minus dan data yang dikirim di halaman itu.

**Apakah skor dari AI bisa langsung dipakai?**
Anggap sebagai **usulan**. Baca alasan dan buktinya, terutama untuk jawaban yang meragukan. Model kecil bisa keliru, misalnya salah menghitung jumlah poin yang disebut siswa. Nilai akhir tetap diisi guru.

**Kenapa ada kutipan yang ditandai "perlu dicek"?**
App mencocokkan setiap kutipan dengan jawaban asli. Kalau tidak ditemukan persis, bisa jadi AI meringkas atau salah mengutip. Cek bagian jawaban itu sendiri.

**Kata kunci saya "tidak ditemukan", padahal siswa menjawabnya.**
Kata kunci dicari sama persis. "Banjir" tidak cocok dengan "kebanjiran", dan sinonim tidak terhitung. Hasil kata kunci tidak mengubah skor.

**Pemeriksaannya lambat.**

- Pakai gaya **Ringkas** (2–3× lebih cepat dari Lengkap).
- Matikan **Cek konsistensi** (membuat waktu 2×).
- Pakai model **Ringan**.
- Tutup app lain yang berat, terutama browser dengan banyak tab. Di Mac RAM 8 GB, kalau **Activity Monitor → Memory → Memory Pressure** kuning atau merah, penilaian bisa melambat sampai 3×.
- MacBook Air tidak punya kipas; setelah beberapa menit kerja berat kecepatannya bisa turun.
- Jalankan **Tes kecepatan** dan kirim laporannya ke pengembang.

**Kenapa skor bisa beda antara Ringkas dan Lengkap, atau antara dua laptop?**
Untuk jawaban yang berada di perbatasan dua level, model kecil bisa jatuh ke level yang berbeda karena perbedaan kecil (gaya feedback, perangkat). Contoh: esai yang menyebut dampak keempat tapi penjelasannya tipis bisa dinilai level 3 atau 4. Nyalakan **Cek konsistensi** kalau ingin kriteria seperti ini ditandai, dan baca alasannya sebelum memutuskan.

**Hasilnya kacau, misalnya "GGGG…".**
Beberapa GPU lama menghitung salah. Di mode **Otomatis**, app mendeteksinya dan pindah ke CPU. Kalau masih terjadi, buka **Model AI** → **Diproses dengan** → **CPU saja**.

**Mac bilang Qoreksian "rusak" (_damaged_).**
Jalankan `xattr -cr "/Applications/Qoreksian.app"` di Terminal. Lihat [Memasang Qoreksian](Memasang-Qoreksian).

**File rubrik saya tidak bisa dibaca.**

- `.doc` (Word lama): simpan ulang sebagai `.docx`.
- PDF hasil scan atau foto: ketik atau tempel rubriknya, atau tulis di editor.

**Bisakah menilai satu kelas sekaligus?**
Belum. Fitur ini sedang dirancang (Fase 3): impor jawaban dari Excel/CSV (misalnya hasil Google Form), antrian penilaian, rekap, dan ekspor ke format e-Rapor.

**Bagaimana melaporkan masalah?**
Buat _issue_ di [GitHub](https://github.com/aldirafa/qoreksian/issues), sertakan laporan dari **Tes kecepatan** kalau masalahnya soal kecepatan. Jangan sertakan jawaban siswa yang asli.
