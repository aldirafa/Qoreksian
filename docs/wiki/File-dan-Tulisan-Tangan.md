# File per siswa dan tulisan tangan

Kalau jawaban siswa ada di file terpisah (satu file Word per siswa, foto lembar jawaban, PDF hasil scan), pakai **Impor file per siswa** di tab **Siswa & nilai**.

## 1. Siapkan file

| Jenis jawaban  | File yang bisa dipakai                                |
| -------------- | ----------------------------------------------------- |
| Diketik        | Word (`.docx`), PDF berisi teks, teks (`.txt`, `.md`) |
| Tulisan tangan | Foto (`.jpg`, `.png`, `.webp`), PDF hasil scan        |

- Satu siswa boleh punya beberapa file, misalnya satu foto per halaman.
- Beri nama file dengan nama siswa. Boleh diawali no. absen atau NIS, dan diakhiri nomor halaman:
  - `01 Budi Santoso hal 1.jpg`, `01 Budi Santoso hal 2.jpg`
  - `0012345678_Siti_Aminah.docx`
  - `Rina (1).jpg`, `Rina (2).jpg`
- Foto HEIC dari iPhone belum bisa dibaca. Simpan sebagai JPG dulu (di iPhone: Pengaturan › Kamera › Format › Paling Kompatibel).
- Foto yang terang, tegak, dan memenuhi lembar memberi hasil terbaik.

## 2. Impor

1. Klik **Impor file per siswa**, lalu **Pilih file**. Pilih semua file sekaligus.
2. App mencocokkan file ke siswa dari namanya: NIS, nama (cukup kata depannya, misalnya `Budi S`), atau no. absen. File yang tidak cocok jadi **Siswa baru**; ganti pilihannya kalau salah.
3. Klik **Impor jawaban**. Jawaban yang diketik langsung masuk. Foto dan PDF hasil scan disimpan bersama tugas di laptop ini.

Kalau siswa sudah punya jawaban, app bertanya dulu sebelum menggantinya.

## 3. Baca tulisan tangan

Jawaban tulisan tangan berstatus **belum dibaca**. Saat Anda klik tombol mulai di bagian atas, AI di laptop ini membaca fotonya dulu, satu halaman demi satu halaman, lalu menilai siswa lain yang jawabannya sudah siap. Membaca foto tidak memakai internet, kecuali Anda memilih [AI online](AI-Online) untuk membaca foto.

Dengan AI lokal, lamanya kira-kira **1–1,5 menit per halaman** di laptop tanpa GPU, lebih cepat dengan GPU. AI online biasanya jauh lebih cepat. Perkiraan waktunya muncul sebelum mulai dan makin tepat setelah halaman pertama.

## 4. Cek transkrip

Setelah dibaca, statusnya **cek transkrip**. Buka siswanya:

- Foto ada di kiri, teks hasil bacaan AI di kanan. Klik foto untuk memperbesar.
- Betulkan kata yang salah baca. Kata yang tidak terbaca ditandai **[?]**.
- **AI kadang membetulkan salah eja siswa tanpa sengaja** (misalnya `sehinga` ditulis `sehingga`). Kalau ejaan ikut dinilai, cocokkan ejaannya dengan foto.
- Klik **Transkrip sudah benar**. Baru setelah itu jawabannya bisa dinilai.

Tombol **Baca ulang dengan AI** membaca fotonya lagi. Anda juga bisa mengetik jawabannya sendiri tanpa AI, lalu menandainya benar.

Nilai selalu diberikan dari teks transkrip, bukan dari fotonya. Foto tetap bisa dilihat lewat **Lihat foto jawaban** saat memeriksa nilai.

## Privasi

Foto disimpan di folder data Qoreksian di laptop ini, bersama tugasnya, dan ikut terhapus saat tugas dihapus. Foto tidak dikirim ke mana pun, kecuali Anda menyalakan [AI online](AI-Online): fotonya lalu dikirim ke layanan yang Anda pilih untuk dibaca.
