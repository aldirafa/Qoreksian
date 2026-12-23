<p align="center">
  <img src="./assets/readme/hero.svg" width="100%" alt="Qoreksian: periksa jawaban esai dengan rubrik. AI memberi usulan, guru yang memutuskan.">
</p>

<p align="center">
  <a href="https://github.com/aldirafa/Qoreksian/releases/latest"><b>Unduh rilis terbaru</b></a> ·
  <a href="https://github.com/aldirafa/Qoreksian/wiki">Panduan guru (wiki)</a> ·
  <a href="docs/PLAN.md">Rencana pengembangan</a> ·
  <a href="#in-english">English</a>
</p>

Qoreksian adalah aplikasi desktop untuk guru yang memeriksa jawaban esai. Guru memasukkan soal dan rubrik, lalu AI di laptop guru mengusulkan level, skor, alasan, dan saran untuk setiap kriteria, lengkap dengan kutipan dari jawaban siswa sebagai bukti. **Nilai akhir tetap keputusan guru.**

> **Status: beta (`0.2.0-beta.1`).** Siap dicoba guru. Uji lapangan bersama guru dijadwalkan Januari 2027.

## Seperti apa hasilnya

<p align="center">
  <img src="./assets/readme/screenshot-penilaian.png" width="100%" alt="Layar penilaian satu siswa: kalimat di jawaban yang menjadi bukti disorot kuning, lalu kriteria Isi dengan usulan level 3, skor 3 dari 3, alasan untuk guru, bukti yang ditemukan, dan saran untuk siswa.">
</p>

Setiap usulan menyertakan **kutipan bukti** dari jawaban siswa. Kutipan yang tidak ditemukan persis di jawaban diberi tanda _perlu dicek_, jadi guru tahu bagian mana yang harus dibaca ulang.

<p align="center">
  <img src="./assets/readme/screenshot-satu-kelas.png" width="100%" alt="Daftar satu kelas: delapan siswa dengan skor per kriteria, jumlah, nilai akhir, dan status seperti selesai, perlu dicek, atau cek transkrip.">
</p>

Satu kelas dinilai lewat **antrean** yang bisa dijeda dan dilanjutkan. Rekapnya bisa diekspor ke Excel, dan feedback per siswa bisa dibuat sebagai PDF.

<p align="center">
  <img src="./assets/readme/screenshot-transkrip.png" width="100%" alt="Layar cek transkrip: foto jawaban tulisan tangan di kiri, teks hasil bacaan AI di kanan untuk dicocokkan dan dibetulkan guru.">
</p>

Jawaban **tulisan tangan** bisa difoto. AI membaca fotonya, lalu guru mencocokkan teksnya dengan foto sebelum jawaban dinilai.

## Yang bisa dilakukan

- **Rubrik:** baca dari Word, Excel, atau PDF, atau pakai template umum per jenis soal. Rubrik bisa disimpan dan dipakai lagi.
- **Satu jawaban atau satu kelas:** tempel jawaban, impor dari Excel/CSV, atau impor file per siswa (Word, PDF, teks, foto).
- **Nilai akhir:** isi dengan rumus dari skor rubrik, atau ketik sendiri.
- **Kalibrasi:** catatan penilaian per kriteria, plus contoh dari nilai yang sudah Anda beri, supaya usulan AI makin cocok dengan cara Anda menilai. Ada juga statistik seberapa sering usulan AI cocok dengan nilai Anda.
- **Hasil:** salin, ekspor rekap Excel, atau PDF feedback per siswa maupun gabungan untuk dicetak.
- **Update otomatis:** app memberi tahu kalau ada versi baru, lengkap dengan catatan perubahannya, lalu memasangnya dengan satu klik.

## Privasi

- **Bawaan: semua di laptop.** AI berjalan di laptop guru lewat [llama.cpp](https://github.com/ggml-org/llama.cpp). Jawaban siswa tidak dikirim ke mana pun, dan setelah model terpasang app bisa dipakai tanpa internet.
- **AI online itu pilihan.** Guru bisa memakai layanan AI online (misalnya untuk tulisan tangan yang sulit dibaca, atau laptop yang lambat). App menjelaskan plus-minus dan data apa saja yang dikirim sebelum pilihan ini aktif. Lihat [AI online](https://github.com/aldirafa/Qoreksian/wiki/AI-Online).

## Mulai memakai

1. Unduh installer dari [halaman rilis](https://github.com/aldirafa/Qoreksian/releases/latest):

   | OS                          | File                        |
   | --------------------------- | --------------------------- |
   | Windows 10/11               | `.exe`                      |
   | macOS 13.3+ (Apple Silicon) | `.dmg`                      |
   | Linux                       | `.AppImage`, `.deb`, `.rpm` |

2. Buka app. Panduan awal akan membantu memasang model AI (sekali saja, sekitar 3–7 GB), lewat download atau dari flashdisk.

   | Pilihan     | Model       | Ukuran | Untuk             |
   | ----------- | ----------- | ------ | ----------------- |
   | **Ringan**  | Qwen3.5 4B  | 3,2 GB | Laptop RAM 8 GB   |
   | **Standar** | Gemma 4 12B | 6,9 GB | Laptop RAM 16 GB+ |

3. Buat tugas, masukkan soal dan rubrik, lalu mulai menilai.

<details>
<summary><b>Muncul peringatan saat membuka app?</b></summary>

Installer belum memakai code signing, jadi sistem operasi memberi peringatan.

- **Windows:** di layar SmartScreen, klik **More info** → **Run anyway**.
- **macOS:** setelah app dipindah ke folder Applications, buka **Terminal** dan jalankan:

  ```sh
  xattr -cr "/Applications/Qoreksian.app"
  ```

  Tanpa langkah ini macOS akan bilang app "rusak" (_damaged_). Perintah ini hanya menghapus tanda "diunduh dari internet". Lakukan hanya untuk installer dari halaman rilis resmi repo ini.

Update otomatis berjalan di Windows (`.exe`), macOS, dan Linux versi AppImage. Paket `.deb` dan `.rpm` diperbarui dengan memasang versi baru secara manual. Detailnya ada di [Memasang Qoreksian](https://github.com/aldirafa/Qoreksian/wiki/Memasang-Qoreksian).

</details>

## In English

**Qoreksian** is a desktop app (Windows, macOS, Linux) that helps teachers grade essay answers against a rubric. For each criterion, a local AI model suggests a level, a score, its reasoning, and feedback for the student, with quotes from the answer as evidence. The teacher makes the final call.

- Runs offline by default: the model runs on the teacher's laptop through llama.cpp, so student data stays on the device. Online AI providers are opt-in.
- Grades one answer or a whole class, including photos of handwritten work, and exports to Excel and PDF.
- The app is in Indonesian and English. The teacher guides in the wiki are in Indonesian; the [developer pages](https://github.com/aldirafa/Qoreksian/wiki/Dev-Setup) are in English.

## Pengembangan

Butuh [bun](https://bun.sh) 1.3+, [Rust](https://rustup.rs) 1.92+, dan [library sistem untuk Tauri](https://tauri.app/start/prerequisites/).

```sh
bun install          # pasang dependency
bun run app:dev      # jalankan app desktop (hot reload)
bun run check        # lint + typecheck + test
bun run app:build    # buat installer untuk OS saat ini
```

Panduan pengembang (bahasa Inggris) ada di wiki: [Setup](https://github.com/aldirafa/Qoreksian/wiki/Dev-Setup), [Architecture](https://github.com/aldirafa/Qoreksian/wiki/Dev-Architecture), [Grading Engine](https://github.com/aldirafa/Qoreksian/wiki/Dev-Grading-Engine), dan [CI and Releases](https://github.com/aldirafa/Qoreksian/wiki/Dev-CI-and-Releases). Sumber wiki ada di [`docs/wiki/`](docs/wiki) dan disalin ke wiki otomatis setiap kali `main` berubah. Riwayat perubahan ada di [CHANGELOG.md](CHANGELOG.md).

## Lisensi

Apache-2.0. Lihat [LICENSE](LICENSE). Proyek ini awalnya berasal dari template demo Vercel AI SDK.
