# Menilai satu kelas

Buka menu **Tugas satu kelas**. Satu **tugas** berisi satu soal, satu rubrik, pengaturan penilaian, dan jawaban semua siswa. AI menilai jawaban satu per satu; Anda tinggal mengecek hasilnya dan mengisi nilai akhir.

Tugas disimpan di laptop ini saja. Kalau app ditutup atau laptop mati, hasil yang sudah ada tetap tersimpan dan penilaian bisa dilanjutkan.

## 1. Buat tugas

Klik **Tugas baru**. Kalau di halaman [Periksa jawaban](Memeriksa-Jawaban) sudah ada soal dan rubrik, centang **Pakai soal, rubrik, dan pengaturan dari halaman Periksa jawaban** supaya tidak perlu mengisi ulang.

Di tab **Soal & rubrik**, isi:

- **Soal** dan bahasa jawaban siswa.
- **Rubrik**: rubrik tersimpan, file, teks, tulis sendiri, atau draf dari AI. Penjelasan lengkap: [Rubrik](Rubrik). Tugas satu kelas selalu memakai rubrik; mode "masukan saja tanpa skor" hanya ada di Periksa jawaban.
- **Pengaturan penilaian**: sama seperti di Periksa jawaban. Kalau sapaan **Nama siswa** dipilih, saran menyapa setiap siswa dengan namanya. Nama yang ditulis huruf kapital semua (misalnya dari daftar e-Rapor) ditulis biasa: "BUDI SANTOSO" menjadi "Budi Santoso".

Setelah ada siswa yang dinilai, **rubrik dikunci** supaya semua siswa dinilai dengan rubrik yang sama. Untuk rubrik lain, buat tugas baru.

## 2. Masukkan jawaban siswa

Di tab **Siswa & nilai** ada empat cara, yang bisa dicampur:

**Impor dari Excel/CSV.** Misalnya hasil unduhan Google Form (`.xlsx` atau `.csv`), satu baris satu siswa.

1. Pilih file. Kalau ada beberapa sheet, pilih sheet-nya.
2. Cek kolom yang ditebak app: **Nama siswa** dan **Jawaban** wajib; **NIS/NISN** dan **No. absen** opsional. Kolom lain (timestamp, email) diabaikan.
3. App menandai jawaban kosong, nama yang muncul dua kali, dan jawaban yang terlalu panjang sebelum Anda menekan **Tambahkan**.

Kalau Google Form berisi beberapa soal esai, satu tugas menilai satu soal (satu kolom). Untuk soal berikutnya, buat tugas baru dari file yang sama; app mengingat kolom yang Anda pilih terakhir.

**Impor file per siswa**: satu atau beberapa file per siswa, diketik (Word, PDF, teks) atau tulisan tangan (foto, PDF hasil scan). Tulisan tangan dibaca AI dulu, lalu Anda cek transkripnya. Lihat [File per siswa dan tulisan tangan](File-dan-Tulisan-Tangan).

**Tempel jawaban** satu per satu: isi nama, tempel jawaban, lalu **Tambah dan lanjut**. Cocok untuk siswa susulan.

**Mulai dari daftar kelas**: kalau sudah pernah menyimpan daftar kelas, siswa langsung masuk daftar. Jawaban lalu diisi lewat impor (dicocokkan dengan NIS, lalu nama) atau ditempel.

### Belajar dari nilai yang sudah Anda periksa

Di langkah Pengaturan ada pilihan **Belajar dari nilai yang sudah saya periksa** (uji coba, bawaan: mati). Saat menilai siswa berikutnya, AI diberi sampai **2 jawaban siswa lain** yang nilainya sudah Anda ubah atau tandai sudah dicek, beserta nilai Anda, sebagai patokan. Jawaban yang nilainya Anda ubah didahulukan, dan dipilih yang levelnya berbeda.

Cara memakainya:

1. Nilai beberapa siswa dulu (misalnya 3–5), lalu **Jeda**.
2. Periksa hasilnya; ubah yang kurang tepat atau **Tandai sudah dicek**.
3. **Lanjutkan**. Siswa berikutnya dinilai dengan contoh dari Anda.

Penilaian jadi sedikit lebih lama karena AI membaca contohnya juga. Pilihan ini masih uji coba: di uji kami dengan model Ringan, contoh belum membuat nilai AI lebih dekat dengan nilai guru. Kalau Anda mencobanya, lihat hasilnya di **Statistik ketelitian AI**.

## 3. Nilai semua

Klik **Nilai N siswa yang belum dinilai**. Sebelum mulai, app menampilkan **perkiraan waktu** dari kecepatan laptop ini. Perkiraan pertama masih kasar dan jadi lebih tepat setelah siswa pertama selesai.

Kira-kira untuk 35 siswa × 3 kriteria, gaya Ringkas, model Ringan:

| Laptop                    | Satu kelas   |
| ------------------------- | ------------ |
| MacBook Air M1 8 GB       | ±40–45 menit |
| Laptop Windows (CPU saja) | ±60–65 menit |

Contoh nyata: laptop Windows (CPU), model Ringan, gaya Lengkap, 26 siswa × 4 kriteria selesai dalam ±1 jam 38 menit (±56 detik per kriteria). Perkiraan di app memakai kecepatan laptop Anda sendiri dan makin tepat setelah beberapa siswa.

Dengan cek konsistensi, waktunya sekitar 2×. Jadi **mulai, lalu tinggal saja**:

- Laptop dijaga supaya tidak tidur selama penilaian berjalan (layar tetap boleh mati). Di Mac, **jangan tutup layarnya**: menutup layar tetap membuat Mac tidur. **Colokkan ke listrik** supaya baterai tidak habis di tengah jalan.
- Anda boleh membuka halaman lain di app. Selama satu kelas dinilai, halaman Periksa jawaban menunggu dulu, karena AI hanya bisa mengerjakan satu hal sekaligus.
- **Jeda** menghentikan penilaian sementara; **Lanjutkan** meneruskan dari siswa berikutnya. Kriteria yang sudah selesai tidak dinilai ulang. Setelah menekan Jeda, tunggu beberapa detik sampai AI berhenti.
- Kalau app ditutup di tengah jalan, app bertanya dulu. Tidak ada yang hilang: buka lagi tugasnya dan tekan **Lanjutkan**.
- Kalau AI gagal untuk satu kriteria, siswa itu ditandai **perlu dicek** dan antrian tetap jalan. Kalau mesin AI bermasalah, penilaian berhenti dan hasil yang sudah ada tetap tersimpan.
- Setelah selesai, app menampilkan berapa siswa yang dinilai, lama waktunya, dan model yang dipakai. Catatan ini hanya di layar, tidak ikut ke ekspor.

## 4. Cek hasilnya

Tabel siswa menampilkan skor tiap kriteria, jumlah, nilai akhir, dan status:

| Status               | Artinya                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------ |
| **belum dinilai**    | Belum semua kriteria dinilai.                                                                    |
| **selesai**          | Semua kriteria dinilai, tidak ada tanda bahaya.                                                  |
| **perlu dicek**      | Ada kutipan bukti yang tidak ditemukan, penilaian kedua berbeda, atau AI gagal di satu kriteria. |
| **sudah dicek guru** | Anda menandainya sudah dicek.                                                                    |
| **jawaban kosong**   | Tidak dinilai.                                                                                   |
| **terlalu panjang**  | Lebih dari ±12.000 karakter, terlalu panjang untuk dibaca AI sekaligus. Nilai sendiri.           |

Pakai filter **Perlu dicek** untuk mulai dari yang paling berisiko. Klik nama siswa untuk membuka hasilnya: sama seperti di Periksa jawaban (bukti disorot, level/skor/alasan/saran bisa diubah). Tombol **Tandai sudah dicek** langsung membuka siswa berikutnya.

Di halaman siswa juga ada **Ubah jawaban** (hasilnya dihapus, lalu nilai ulang) dan **Nilai ulang**.

## 5. Nilai akhir

Nilai akhir tetap keputusan Anda. Tombol **Isi nilai akhir** mengisinya dengan rumus:

> jumlah skor ÷ skor maksimal × nilai maksimal

- Pilih **nilai maksimal** (misalnya 100 atau 10), **pembulatan** (ke terdekat, ke bawah, ke atas), dan jumlah **desimal**.
- App menampilkan pratinjau dulu. Hanya siswa yang semua kriterianya sudah dinilai yang diisi.
- Nilai yang sudah Anda ubah sendiri **tidak ditimpa**, kecuali Anda mencentang "Timpa juga".
- Hasilnya tetap bisa diubah per siswa. Rumus yang dipakai dicatat di sheet Info saat ekspor.

## 6. Ekspor

- **Ekspor rekap Excel** membuat file dengan tiga sheet:
  - **Rekap**: satu baris per siswa: no, nama, NIS, skor tiap kriteria, jumlah, nilai akhir, status, catatan guru. Kolom NIS, nama, dan nilai akhir bisa disalin-tempel ke template e-Rapor.
  - **Detail**: satu baris per siswa per kriteria: level, skor, alasan, saran, bukti.
  - **Info**: soal, rubrik, model, gaya feedback, dan rumus nilai akhir.
- **Salin semua saran**: saran untuk tiap siswa sebagai teks, siap dibagikan.
- **PDF feedback per siswa**: pilih folder, lalu app membuat satu PDF per siswa (nama file: no. absen dan nama), siap dikirim lewat WhatsApp atau Google Classroom.
- **PDF feedback gabungan**: satu PDF berisi semua siswa, satu siswa per halaman, untuk dicetak.

Isi PDF: nilai per kriteria dan jumlah, nilai akhir (kalau sudah diisi), deskripsi level yang dicapai, saran, catatan guru, dan jawaban siswa dengan bukti yang disorot. **Alasan AI tidak ikut**, karena ditulis untuk guru. Hanya siswa yang semua kriterianya sudah dinilai. Kalau ada siswa yang belum Anda tandai sudah dicek, app bertanya dulu.

Mengisi template impor e-Rapor secara langsung sedang disiapkan.

## Statistik ketelitian AI

Di bawah daftar tugas ada kartu **Statistik ketelitian AI**: dari nilai yang Anda periksa (diubah atau ditandai sudah dicek), berapa yang Anda biarkan apa adanya dan berapa yang selisihnya paling banyak satu level.

- Disimpan **hanya di laptop ini** dan **hanya angka**: tanpa nama, jawaban, atau komentar siswa. Tetap ada setelah tugasnya dihapus.
- **Ekspor statistik (Excel)** membuat file berisi angka per tugas dan per kriteria. Kalau ingin membantu memperbaiki Qoreksian, kirim file ini ke pengembang. Tidak ada yang dikirim otomatis.
- **Hapus statistik** menghapus semua angka itu (tugas tidak ikut terhapus).

## Daftar kelas

**Simpan sebagai daftar kelas** (di bawah tabel siswa, atau setelah impor) menyimpan **nama, NIS, dan no. absen** saja, tanpa jawaban. Daftar kelas bisa diubah atau dihapus di halaman Tugas satu kelas, dan tidak ikut terhapus bersama tugas.

## Hapus tugas lama

Tugas berisi data siswa dan hanya ada di laptop ini. Di bagian bawah halaman Tugas satu kelas ada pengaturan **Hapus tugas lama**:

- **Manual** (default): tugas tetap ada sampai Anda menghapusnya.
- **Otomatis**: tugas yang tidak dibuka selama 30, 90, atau 180 hari dihapus. Saat app dibuka, app menampilkan daftarnya dulu dengan tombol **Simpan rekap dulu** dan **Batalkan**.

Tugas yang penilaiannya belum selesai tidak pernah dihapus otomatis.
