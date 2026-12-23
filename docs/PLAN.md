# Qoreksian: Rencana Pengembangan

> Status: **Fase 3 dikerjakan** (penilaian satu kelas, §8), kecuali isi template e-Rapor (§8.5.1) yang menunggu format asli dari guru. Berikutnya: tes Fase 3 di Windows dan Mac.
>
> Keputusan yang sudah diambil:
> - Dua cara memasang model: **download dari Hugging Face** atau **import dari flashdisk**; dan dua pilihan model: **Ringan** dan **Standar** (§4). Model tidak ditaruh di GitHub Releases.
> - Foto tulisan tangan: transkripsi → verifikasi guru → penilaian (§5).
> - Platform: **Windows, macOS (Apple Silicon saja), dan Linux**. llama.cpp tidak menerbitkan build macOS Intel.
> - Installer **tanpa code signing** untuk saat ini; pengguna Mac menjalankan `xattr` (lihat README).
> - Nama app: **Qoreksian** (§14).

## 1. Tujuan

Aplikasi desktop (Windows, macOS & Linux) yang membantu guru **menilai jawaban esai siswa berdasarkan rubrik**, dengan AI yang berjalan **sepenuhnya offline** di laptop guru. Data siswa tidak pernah keluar dari laptop.

Prinsip utama: **AI memberi saran, guru yang memutuskan.** Setiap skor bisa dilihat alasannya, bukti kutipannya, dan bisa diubah guru.

## 2. Target perangkat (batasan paling penting)

| Profil            | Spek tipikal                             | Implikasi                                                                                     |
| ----------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| Windows "minimum" | Win 11, RAM 8 GB, iGPU (Intel/AMD)       | Model ≤ 4B parameter, kuantisasi Q4. Inference via Vulkan (iGPU) atau CPU. Lambat tapi jalan. |
| Mac               | MacBook Air Apple Silicon (M1+), 8–16 GB | Metal, unified memory. Jauh lebih cepat; bisa model 4B–8B.                                    |

Estimasi kasar di 8 GB / iGPU: satu esai ±300 kata dengan 4 kriteria rubrik ≈ **30–90 detik**. Di Mac M1 kira-kira 2–4× lebih cepat. Penilaian satu kelas (30 siswa) dijalankan sebagai **antrian batch** di latar belakang. Angka pastinya akan diukur di fase 1.

Sisa RAM untuk Windows + app ≈ 4–5 GB, jadi **model (bobot + mmproj vision + KV cache) harus muat di ±3.5 GB**.

## 3. Stack

| Lapisan         | Pilihan                                                         | Alasan                                                                                                                                                                                                      |
| --------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shell desktop   | **Tauri 2** (Rust)                                              | Installer kecil (±2 MB tanpa model & engine; diukur di Fase 0), RAM rendah dibanding Electron, penting untuk laptop 8 GB.                                                                                   |
| Frontend        | **Vite + React 19 + TypeScript + Tailwind v4**                  | Sesuai permintaan. Komponen shadcn/ui yang sudah ada dipakai ulang.                                                                                                                                         |
| Package manager | **bun**                                                         | Sesuai permintaan. Hapus `pnpm-lock.yaml`.                                                                                                                                                                  |
| Inference       | **llama.cpp (`llama-server`) sebagai sidecar Tauri**            | Satu engine untuk teks + vision. Backend Vulkan (Windows iGPU), Metal (Mac), fallback CPU. API OpenAI-compatible, **structured output (JSON schema → grammar)** sehingga hasil penilaian selalu valid JSON. |
| Database        | **SQLite** (via `tauri-plugin-sql`)                             | Kelas, tugas, rubrik, jawaban, nilai; semua lokal.                                                                                                                                                          |
| Parsing file    | `mammoth` (DOCX), `pdfjs-dist` (PDF), `SheetJS/xlsx` (CSV/XLSX) | Semua berjalan lokal di frontend.                                                                                                                                                                           |
| Export          | XLSX (SheetJS), PDF feedback per siswa                          |                                                                                                                                                                                                             |
| i18n UI         | `i18next`: Bahasa Indonesia + English                           |                                                                                                                                                                                                             |

Alternatif yang dipertimbangkan:

- **Ollama:** guru harus install terpisah; tidak cocok untuk "satu installer".
- **Embed llama.cpp via crate Rust:** lebih rapat, tapi build multi-backend lebih rumit. Sidecar lebih mudah di-update dan crash-nya tidak menjatuhkan app.
- **WebLLM/WebGPU di webview:** dukungan WebGPU di WebView2/WKWebView belum konsisten, dan memorinya lebih boros.

## 4. Model AI

Model **tidak dibundel di installer** (terlalu besar). Saat pertama dibuka, app menawarkan:

1. **Download otomatis** (sekali, dengan resume + verifikasi checksum), atau
2. **Import file `.gguf` dari flashdisk**, untuk sekolah tanpa internet; satu guru download, lalu dibagikan.

Guru hanya melihat **dua pilihan**: **Ringan** dan **Standar**. App merekomendasikan salah satunya berdasarkan RAM yang terdeteksi, dan guru bisa ganti manual:

| Pilihan     | Model       | File (Hugging Face `ggml-org`)                                 | Ukuran | RAM    |
| ----------- | ----------- | -------------------------------------------------------------- | ------ | ------ |
| **Ringan**  | Qwen3.5 4B  | `Qwen3.5-4B-Q4_K_M.gguf` + `mmproj-Qwen3.5-4B-Q8_0.gguf`       | 3,4 GB | 8 GB   |
| **Standar** | Gemma 4 12B | `gemma-4-12B-it-Q4_0.gguf` + `mmproj-gemma-4-12B-it-Q8_0.gguf` | 7,4 GB | 16 GB+ |

Keduanya Apache-2.0, tidak perlu login, multibahasa, dan punya vision. Revisi repo dan SHA-256 dikunci di `src-tauri/src/catalog.rs`. Rekomendasi otomatis: Standar bila RAM ≥ 14 GiB (laptop "16 GB"), selain itu Ringan.

Kandidat lain yang dilihat: Gemma 4 E4B (5,2 GB dengan mmproj, terlalu besar untuk 8 GB), Gemma 4 E2B (muat, tapi lebih lemah dari Qwen3.5 4B), Gemma 3 / Qwen3-VL (sudah tergantikan).

### Engine (llama.cpp)

- `llama-server` dari rilis resmi llama.cpp (versi dikunci di `scripts/llama.json`), dibundel sebagai resource Tauri: Windows **Vulkan** (iGPU Intel/AMD, fallback CPU), macOS **Metal** (arm64), Linux **Vulkan**. Checksum arsip dicek terhadap digest rilis GitHub saat build.
- Berjalan di `127.0.0.1`, port acak, **API key acak** (via env, tidak terlihat di daftar proses), `--offline`, `--reasoning off`, `--parallel 1`, konteks 8192.
- GPU dideteksi dengan `llama-server --list-devices`.
- Server ikut mati saat app ditutup. Kalau app crash/di-kill: di Linux server langsung mati (PDEATHSIG); di Windows/macOS server yatim dimatikan saat app dibuka lagi (PID file).
- Frontend tidak pernah bicara langsung ke server: semua lewat command Rust (`llm_chat`, streaming via Tauri Channel).

### Hasil uji awal (server cloud, 4 vCPU Xeon, tanpa GPU)

| Model                 | Muat  | Nilai 1 kriteria (esai ±180 kata) | Baca prompt | Tulis     | Baca gambar | Konsisten        |
| --------------------- | ----- | --------------------------------- | ----------- | --------- | ----------- | ---------------- |
| Ringan (Qwen3.5 4B)   | 4,8 s | ±40 s                             | ±100 tok/s  | 7,7 tok/s | 8,4 s       | ya (level 4, 2×) |
| Standar (Gemma 4 12B) | ±11 s | ±75 s                             | ±29 tok/s   | 4,5 tok/s | 12,9 s      | ya (level 4, 2×) |

Kedua model memberi level yang sama dengan bukti kutipan yang persis ada di esai. Memori di CPU: Ringan ±3,9 GB privat (+3 GB cache file yang bisa dilepas OS); Standar ±13 GB RSS, karena llama.cpp menyalin bobot ke format khusus CPU. `--no-repack` menurunkannya ke 7,8 GB tapi 40% lebih lambat. Keputusan ditunda sampai ada angka dari laptop asli dengan GPU.

### Hasil laptop asli

| Perangkat                                                    | Model               | Muat   | Nilai 1 kriteria             | Baca prompt   | Tulis         | Baca gambar | Konsisten        |
| ------------------------------------------------------------ | ------------------- | ------ | ---------------------------- | ------------- | ------------- | ----------- | ---------------- |
| MacBook Air M1, RAM 8 GB (Metal)                             | Ringan (Qwen3.5 4B) | 6,4 s  | ±24 s                        | 139–181 tok/s | 16,5 tok/s    | 4,3 s       | ya (level 4, 2×) |
| Windows 11, i7-8700T, RAM 12 GB (Vulkan, AMD Radeon R7 M460) | Ringan              | 145 s  | 114–122 s, **jawaban kacau** | 15–24 tok/s   | 5,1 tok/s     | 60 s, kacau | –                |
| Windows 11, i7-8700T, RAM 12 GB (CPU saja, Ringkas)          | Ringan              | 15,9 s | ±36 s                        | 32–33 tok/s   | 5,5–5,9 tok/s | 17,7 s      | ya (level 4, 2×) |
| Windows 11, i7-8700T, RAM 12 GB (CPU saja, Lengkap)          | Ringan              | 15,9 s | ±69 s                        | 33 tok/s      | 5,6 tok/s     | 29,3 s      | ya (level 4, 2×) |

**Uji Fase 2 (installer dari `main`, Desember 2026):**

| Perangkat                                            | Gaya    | Nilai 1 kriteria (run 1 / run 2) | Tulis (run 1 / run 2) | Baca rubrik 3×4 | Periksa jawaban 3 kriteria | Skor Budi |
| ---------------------------------------------------- | ------- | -------------------------------- | --------------------- | --------------- | -------------------------- | --------- |
| MacBook Air M1 8 GB (Metal), sambil dicas            | Ringkas | 22,2 s / 33,6 s                  | 7,6 / 5,1 tok/s       | > 70 s          | –                          | 10/12     |
|                                                      | Lengkap | 24,2 s / 72,4 s                  | 15,6 / 4,7 tok/s      |                 | –                          | 12/12     |
| Windows i7-8700T 12 GB (CPU, GPU otomatis dimatikan) | Ringkas | 34,9 s / 36,0 s                  | 5,6 / 5,7 tok/s       | ±136 s          | ±128 s                     | 10/12     |
|                                                      | Lengkap | 71,2 s / 71,4 s                  | 5,8 / 5,8 tok/s       |                 | –                          | 12/12     |

Catatan:

- **Mac melambat di run kedua** (menulis turun sampai 3×), sementara Windows stabil. _Memory pressure_ kuning selama tes, jadi dugaannya RAM 8 GB mepet (swap) dan/atau MacBook Air tanpa kipas menurunkan kecepatan saat panas. Penting untuk Fase 3, karena satu kelas berarti puluhan menit kerja berat.
- **Mode Otomatis bekerja di Windows:** GPU AMD yang rusak dikenali (`knownBroken`) dan model langsung dimuat di CPU.
- **Skor 10/12 vs 12/12** ternyata bukan karena gaya: lihat uji Ringkas di §7.

Catatan Mac: "memori terpakai" tampil 1,1 GB karena bobot model di-mmap dan dipakai GPU (memori terpadu), jadi tidak terhitung sebagai memori proses. Pemakaian nyata ±4 GB. Sejak Fase 2 angkanya minimal sebesar file model.

Catatan Windows: GPU AMD lama (driver Vulkan legacy) menjalankan model tapi hasil hitungannya salah, jadi model menulis "GGGG…". GPU itu juga lebih lambat daripada CPU-nya sendiri. Perbaikannya:

- **Cek GPU otomatis:** setelah model dimuat di GPU, app memberi esai contoh dan meminta model menyalin kalimat pertama paragraf kedua. Kalau jawabannya salah, GPU dianggap rusak. Di mode Otomatis model dimuat ulang di CPU, dan hasil cek disimpan per GPU + model di `gpu-checks.json` (dengan nomor versi cek), sehingga start berikutnya langsung memakai CPU. Riwayat: versi 1 (deret 1–60, ±200 token) dan versi 2 (deret 1–200, ±900 token) sama-sama lolos di GPU AMD itu, padahal penilaian tetap kacau. Jadi masalahnya bukan panjang konteks; dugaan kami hitungan GPU itu meluap hanya untuk isi tertentu, sehingga versi 3 memakai teks esai sungguhan. Belum terbukti menangkap GPU itu; pelindung utamanya adalah jaring pengaman di bawah, yang sudah terbukti bekerja di PC tersebut.
- **Jaring pengaman saat dipakai:** kalau jawaban model berisi huruf/angka yang sama ≥ 12 kali berturut-turut ("GGGG…"), atau llama-server melapor error di tengah streaming, saat berjalan di GPU, jawabannya dibuang, GPU dicatat rusak, dan mode Otomatis memuat ulang model di CPU.
- **Pilihan manual:** Otomatis / GPU / CPU saja. Mode CPU memakai `--device none --no-mmproj-offload`.
- **Gaya feedback:** Ringkas (default) atau Lengkap, dengan kelebihan dan risikonya dijelaskan di app. Diukur di CPU: Ringkas 2,6× lebih cepat untuk Ringan (17,9 s vs 46,9 s) dan 1,9× untuk Standar (36,6 s vs 67,9 s).
- **Memori** ditampilkan sebagai perkiraan: memori yang benar-benar dipegang model (Linux `RssAnon`, Windows `PrivateUsage`, Mac RSS), minimal sebesar file model. Halaman file yang di-mmap tidak lagi ikut terhitung (diperbaiki di Fase 2).

**Berikutnya:** tes ulang di Windows (Otomatis harus pindah ke CPU), lalu tentukan batas rekomendasi RAM, ukuran konteks, dan apakah penilaian per-kriteria cukup cepat (target: ≤ 1 menit per kriteria di laptop 8 GB).

## 5. Sumber jawaban siswa

| Sumber                | Cara masuk                                                           | Catatan                                                                                                 |
| --------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Diketik / di-paste    | Form teks langsung                                                   |                                                                                                         |
| File DOCX / PDF / TXT | Drag & drop, bisa banyak file sekaligus                              | Nama siswa diambil dari nama file (bisa diedit). PDF hasil scan diperlakukan seperti foto.              |
| Google Forms          | Guru export respons ke **CSV/XLSX** (Sheets → Download), lalu import | Wizard pemetaan kolom: kolom nama, kolom jawaban (bisa banyak soal). Tanpa login Google, tetap offline. |
| Foto tulisan tangan   | Drag & drop JPG/PNG/HEIC, atau PDF scan                              | Lihat di bawah.                                                                                         |

**Soal tulisan tangan:** betul, kita tidak perlu engine OCR terpisah; model vision bisa langsung "membaca" foto. Tapi model kecil (yang muat di 8 GB) **masih sering salah baca tulisan tangan**, apalagi tulisan yang berantakan. Jadi alurnya dua langkah:

1. **Transkripsi:** model vision mengubah foto menjadi teks (dengan pra-proses: rotasi otomatis, crop, resize, kontras).
2. **Verifikasi guru:** foto dan transkrip ditampilkan berdampingan, kata yang tidak terbaca ditandai `[?]`, guru membetulkan bila perlu.
3. **Penilaian** dilakukan atas teks yang sudah diverifikasi.

Kenapa tidak langsung menilai dari foto? Karena siswa jadi dinilai berdasarkan _kesalahan baca AI_, dan guru tidak bisa memeriksanya. Dengan dua langkah, kesalahan baca terlihat dan bisa dikoreksi.

## 6. Rubrik

Diputuskan di Fase 2:

- **Guru membawa rubriknya sendiri.** Biasanya rubrik sudah ada di Word atau Excel (dari internet, modul, atau MGMP), lengkap dengan skornya. App membaca file **Word (.docx), Excel (.xlsx/.xls/.ods), PDF**, atau teks yang ditempel. AI mengubahnya jadi struktur, lalu **guru wajib mengecek** hasilnya di editor sebelum dipakai. Foto rubrik tidak didukung (tidak lazim).
- **Bentuk skor mengikuti rubrik guru:** satu angka per level ("Baik = 3"), rentang per level ("16–20"), atau kriteria tanpa level dengan skor maksimal ("Isi: maks 30").
- **Guru bisa menulis rubrik sendiri** di editor tanpa AI.
- **Tidak punya rubrik?** Dua pilihan, masing-masing dijelaskan kelebihan dan risikonya di app:
  - (A, disarankan) **AI membuat draf rubrik dari soal** (plus kunci jawaban kalau ada). Guru mengecek dan mengedit, lalu penilaian berjalan normal dengan skor.
  - (B) **Masukan saja, tanpa skor**: kekuatan, kekurangan, bukti, dan saran.
  - Sengaja **tidak ada** "AI memberi skor tanpa rubrik", karena angka tanpa dasar terlihat meyakinkan padahal mengarang.
- **Rubrik disimpan** sebagai file JSON di folder data app, dan bisa dipakai ulang dari halaman "Rubrik tersimpan".
- **Kata kunci (opsional):** dicari **sama persis** di jawaban dengan pencarian biasa, bukan AI. Hanya huruf besar/kecil yang diabaikan. Hasilnya ditampilkan terpisah dan tidak mengubah skor. Risikonya dijelaskan di app: sinonim, kata berimbuhan, dan maksud tersirat tidak terhitung.
- **Bahasa:** bahasa jawaban dan bahasa alasan/saran diisi bebas, dengan daftar saran.
- **Rubrik holistik dan template rubrik** belum dibuat, karena rubrik datang dari guru.

## 7. Mesin penilaian

1. **Satu pemanggilan AI per kriteria.** Level diberi nomor dari skor terendah (1) ke tertinggi.
2. Output dipaksa ke **JSON schema** dengan urutan bukti → alasan → level → skor → saran, supaya AI memutuskan level setelah melihat bukti:

   ```json
   { "bukti": ["kutipan"], "alasan": "...", "level": 3, "skor": 18, "saran": "..." }
   ```
3. **Skor usulan** dijepit ke rentang level yang dipilih (atau 0..maks untuk kriteria tanpa level). **App tidak menghitung nilai akhir**: app hanya menampilkan jumlah skor kriteria sebagai acuan. Nilai akhir diisi guru sesuai aturannya sendiri. Guru juga bisa mengubah level, skor, alasan, dan saran; usulan asli AI tetap terlihat.
4. **Validasi bukti:** kutipan dicek ada di jawaban, dengan mengabaikan huruf besar/kecil, spasi, dan tanda baca. Kutipan yang tidak ditemukan ditandai "perlu dicek". Bukti yang ditemukan di-highlight di jawaban.
5. `temperature = 0` dan seed tetap.
6. **Cek konsistensi** (opsi, default mati): tiap kriteria dinilai sekali lagi dengan sampling berbeda (temperature 0,7). Kalau level berbeda, kriteria ditandai. Konsekuensinya waktu jadi sekitar 2×.
7. **Tahan prompt injection:** jawaban dibungkus `<jawaban>…</jawaban>` dan AI diberi tahu itu data, bukan perintah.
8. **Sapaan:** "alasan" ditujukan ke guru. "saran" ditujukan ke siswa, dengan sapaan pilihan: nama siswa (kalau kosong, pakai "kamu"), "kamu", "Anda", atau kata bebas, misalnya sapaan daerah.
9. Antrian batch untuk satu kelas: Fase 3 (§8).

### Uji prompt (Ringan, CPU server 4 vCPU)

| Tugas                            | Hasil                                                                   | Waktu                 |
| -------------------------------- | ----------------------------------------------------------------------- | --------------------- |
| Baca rubrik tabel Word / PDF     | 3 kriteria × 4 level, skor tepat; soal ikut terbaca                     | ~75–100 s             |
| Baca rubrik rentang ("41–50")    | rentang dan kriteria "maks 20" tanpa level terbaca benar                | ~50 s                 |
| Baca rubrik Excel (sel digabung) | awalnya kriteria ke-2 terlewat; setelah prompt diperbaiki terbaca semua | ~55 s                 |
| Draf rubrik dari soal            | 4 kriteria, deskripsi konkret; dipersingkat agar lebih cepat            | ~200 s → lebih pendek |
| Nilai 1 kriteria (Ringkas)       | level masuk akal, kutipan valid, saran menyapa nama                     | ~17–33 s              |

### Uji ketelitian gaya Ringkas

Ringan di CPU server, 6 kasus dengan level yang benar sudah ditentukan: esai Budi (4 dampak) untuk 3 kriteria, plus esai dengan 3 dampak, 2 dampak, dan tidak relevan untuk kriteria "Ketepatan isi".

| Varian                                           | Benar | Waktu total |
| ------------------------------------------------ | ----- | ----------- |
| Ringkas (sekarang)                               | 5/6   | 139 s       |
| Ringkas + daftar "poin" siswa sebelum memutuskan | 4/6   | 216 s       |
| Ringkas dengan alasan 3 kalimat                  | 4/6   | 145 s       |
| Lengkap                                          | 4/6   | 216 s       |
| Ringkas + aturan "pakai kutip tunggal"           | 5/6   | 134 s       |
| Lengkap + aturan "pakai kutip tunggal"           | 3/6   | 209 s       |

Kesimpulan:

- Kesalahan yang paling sering: Budi diberi level 3 (atau 2) di "Ketepatan isi". Dampak keempat (masyarakat adat) hanya dijelaskan tipis, sementara rubrik meminta "disertai penjelasan sebab-akibat", jadi ini kasus perbatasan. Bahkan daftar "poin" yang benar berisi 4 dampak tetap berujung level 3.
- **Tidak ada varian yang lebih baik dari Ringkas sekarang**, jadi prompt tidak diubah. Perbedaan 10/12 vs 12/12 di laptop uji adalah kasus perbatasan yang jatuh berbeda di tiap mesin, bukan kelemahan Ringkas.
- Tambahan satu kalimat di prompt sudah cukup menggeser hasil kasus perbatasan. Setiap perubahan prompt harus diuji ulang dengan set ini.
- Untuk jawaban perbatasan, **cek konsistensi** adalah alat yang tepat: kriteria yang hasilnya berubah-ubah akan ditandai.
- Qwen kadang menulis karakter Cina nyasar di akhir alasan (misalnya "dengan阐"). Kalimat yang tidak selesai kini dibuang otomatis.

## 8. Penilaian satu kelas (Fase 3)

> **Status: dikerjakan, kecuali §8.5.1 (template e-Rapor).** Keputusan review ada di §8.7. Panduan guru: [Menilai satu kelas](wiki/Menilai-Satu-Kelas.md).

Yang sudah diputuskan:

- **Jawaban masuk dari Excel/CSV** (misalnya ekspor Google Form) atau **ditempel satu per satu**. Banyak file Word per siswa dan foto belum masuk Fase 3.
- **Skala:** satu kelas, ±30–40 siswa per soal.
- **Hasil:** rekap Excel dan nilai yang siap dimasukkan ke **e-Rapor**.
- **Nilai akhir:** ada tombol isi dengan rumus; hasilnya tetap bisa diubah per siswa (§8.4).
- **Penyimpanan tugas:** guru memilih di pengaturan, hapus manual atau otomatis (§8.1).
- **Daftar kelas:** bisa disimpan kalau guru mau (§8.2).

### 8.1 Tugas

Fase 3 menambah konsep **Tugas**: satu soal + satu rubrik + pengaturan penilaian + daftar siswa beserta jawabannya.

- Halaman baru **Tugas** (daftar tugas) dan **halaman tugas** (siswa, antrian, rekap).
- Rubrik dan pengaturan memakai komponen yang sudah ada di halaman Periksa jawaban. Halaman Periksa jawaban tetap ada untuk memeriksa satu jawaban cepat.
- Tugas **disimpan di laptop** (`tasks/<id>.json` di folder data app) supaya penilaian bisa dilanjutkan setelah app ditutup atau laptop mati. Hasil disimpan per siswa begitu selesai.
- Rubrik **disalin** ke dalam tugas, supaya mengedit rubrik tersimpan tidak mengubah tugas yang sudah dinilai.
- Tugas bisa dihapus. Isinya data siswa, jadi tidak pernah keluar dari laptop.
- **Pengaturan "Hapus tugas lama":**
  - **Manual** (default): tugas tetap ada sampai guru menghapusnya.
  - **Otomatis**: tugas yang tidak dibuka selama 30, 90, atau 180 hari (dipilih guru) dihapus saat app dibuka.
  - Tugas yang antriannya belum selesai tidak pernah dihapus otomatis.
  - Sebelum menghapus otomatis, app menampilkan daftar tugas yang akan dihapus dengan tombol **Simpan dulu** (ekspor rekap) dan **Batalkan**.

### 8.2 Memasukkan jawaban

**A. Impor Excel/CSV** (`.xlsx`, `.xls`, `.ods`, `.csv`)

1. Guru memilih file. Kalau ada lebih dari satu sheet, guru memilih sheet-nya.
2. App menampilkan pratinjau beberapa baris, lalu guru memetakan kolom:
   - **Nama siswa** (wajib). App menebak kolom yang judulnya mengandung "nama".
   - **NIS/NISN atau no. absen** (opsional, untuk mencocokkan ke e-Rapor).
   - **Jawaban** (wajib). App menebak kolom dengan teks terpanjang.
   - Kolom lain (timestamp, email Google Form) diabaikan.
3. Pratinjau hasil: jumlah siswa, jawaban kosong, nama ganda, dan jawaban yang sangat panjang ditandai dulu.

Kalau Google Form berisi beberapa soal esai (satu kolom per soal), satu tugas menilai **satu kolom**. Untuk soal berikutnya, guru membuat tugas baru dari file yang sama; pemetaan nama dan NIS dipakai lagi.

Detail teknis:

- File dibaca di Rust: `calamine` untuk spreadsheet (sudah dipakai), crate `csv` untuk CSV. Command baru `sheet_rows(path)` mengembalikan sel per baris, bukan teks yang dirapikan.
- CSV: deteksi pemisah `,` atau `;` (Excel berbahasa Indonesia sering memakai `;`), buang BOM UTF-8, dan dukung sel berisi baris baru (jawaban panjang Google Form).

**Daftar kelas (opsional)**

- Setelah impor, app menawarkan **Simpan sebagai daftar kelas** (nama kelas, misalnya "VIII B"). Yang disimpan hanya nama, NIS/NISN, dan no. absen, bukan jawaban.
- Saat membuat tugas berikutnya, guru bisa mulai dari daftar kelas: siswa sudah ada, tinggal mengisi jawaban (tempel, atau impor file yang dicocokkan lewat NIS/nama).
- Disimpan di `classes/<id>.json`. Daftar kelas dikelola sendiri (ubah, hapus) dan tidak ikut terhapus otomatis bersama tugas.
- Kalau tidak dipakai, tugas cukup memakai nama dari file jawaban.

**B. Tempel satu per satu**

Form nama + jawaban dengan tombol **Tambah dan lanjut**; daftar siswa ada di samping. Bisa dicampur dengan impor, misalnya untuk siswa susulan.

### 8.3 Antrian penilaian

- Tombol **Nilai semua** (atau hanya yang belum dinilai). Sebelum mulai, app menampilkan **perkiraan waktu** dari kecepatan yang terukur di laptop itu.
- Satu jawaban dinilai pada satu waktu (`--parallel 1`, supaya laptop 8 GB tetap kuat). Hasil muncul per siswa.
- **Jeda**, **lanjutkan**, dan **hentikan**. Kalau app ditutup, sisa antrian bisa dilanjutkan saat dibuka lagi.
- **Laptop tidak tidur** selama antrian berjalan: Windows `SetThreadExecutionState`, macOS IOKit power assertion (setara `caffeinate -i`), Linux `systemd-inhibit` kalau tersedia. Layar tetap boleh mati.
- Satu siswa yang gagal (misalnya jawaban kosong atau AI gagal untuk satu kriteria) tidak menghentikan antrian; siswa itu ditandai.
- Jawaban kosong tidak dikirim ke AI. Jawaban yang terlalu panjang untuk konteks 8192 token ditandai sebelum mulai.

Perkiraan waktu untuk 35 siswa × 3 kriteria, gaya Ringkas, model Ringan:

| Perangkat              | Per kriteria | Satu kelas   |
| ---------------------- | ------------ | ------------ |
| MacBook Air M1 8 GB    | ±24 s        | ±40–45 menit |
| Windows i7-8700T (CPU) | ±36 s        | ±60–65 menit |

Dengan cek konsistensi, waktunya sekitar 2×. Jadi alurnya dirancang untuk **ditinggal**: mulai, kerjakan hal lain, kembali saat selesai.

**Yang akan diukur di awal Fase 3:** urutan penilaian. llama-server memakai ulang awalan prompt yang sama (system prompt + kriteria) dari pemanggilan sebelumnya. Menilai per kriteria (semua siswa untuk kriteria 1, lalu kriteria 2) bisa lebih cepat, tapi hasil per siswa baru lengkap di akhir. Menilai per siswa lebih enak dilihat. Kalau selisihnya kecil, pilih per siswa.

**Hasil pengukuran** (CPU, model Ringan, 3 siswa × 2 kriteria, putaran kedua supaya cache sama): per siswa 184,7 detik, per kriteria 188,5 detik. Pemrosesan prompt (±2.900 token, ±29 detik) sama untuk keduanya, karena awalan yang dipakai ulang hanya system prompt. Jadi app menilai **per siswa**.

**Tes Windows (Fase 3):** laptop Windows, CPU, model Ringan, gaya Lengkap, tanpa cek konsistensi: 26 siswa × 4 kriteria dalam 97 menit 48 detik (±56 detik per kriteria). Laptop tidak tidur (`powercfg /requests` menampilkan `qoreksian.exe` selama penilaian, dan hilang setelah jeda/selesai). Lima dari enam jawaban yang menurut guru paling bagus masuk lima besar skor AI.

### 8.4 Rekap dan review

- **Tabel rekap:** satu baris per siswa: nama, NIS, skor tiap kriteria, jumlah skor, nilai akhir, dan status.
- **Status:**
  - _belum dinilai_
  - _selesai_
  - _perlu dicek_: ada kutipan yang tidak ditemukan, penilaian kedua berbeda, atau satu kriteria gagal
  - _sudah dicek guru_
- Filter "perlu dicek" supaya guru mulai dari yang paling berisiko.
- Klik satu siswa untuk membuka tampilan hasil yang sudah ada (highlight bukti, edit level/skor/alasan/saran). Ada tombol sebelumnya/berikutnya dan tombol **Tandai sudah dicek**.
- **Nilai akhir** tetap keputusan guru. Tombol **Isi nilai akhir dengan rumus**:
  - Guru memilih rumusnya. Bawaannya `jumlah skor ÷ skor maksimal × 100`, dengan pembulatan ke bilangan bulat terdekat (bisa diganti ke bawah atau ke atas). Bisa juga skala lain, misalnya maksimal 10.
  - Pratinjau dulu sebelum diterapkan. Hanya siswa yang sudah dinilai yang diisi.
  - Nilai yang sudah diubah guru secara manual **tidak ditimpa**, kecuali guru memilih "timpa semua".
  - Hasilnya tetap bisa diubah per siswa. Rumus yang dipakai dicatat di sheet Info saat ekspor.
  - App tidak pernah mengisi nilai akhir tanpa tombol ini ditekan.

### 8.5 Ekspor

- **Excel rekap**, dengan sheet:
  - **Rekap**: satu baris per siswa: no, nama, NIS, skor per kriteria, jumlah, nilai akhir, status.
  - **Detail**: satu baris per siswa per kriteria: level, skor, alasan, saran, bukti.
  - **Info**: soal, rubrik, model, dan pengaturan penilaian.
- **Saran untuk siswa:** salin semua saran per siswa sebagai teks, siap dibagikan.
- **e-Rapor:** lihat §8.5.1.

#### 8.5.1 Mengisi template e-Rapor

Yang diketahui dari panduan dan artikel di internet (belum ada template resmi yang bisa diunduh bebas, karena template dibuat oleh aplikasi e-Rapor masing-masing sekolah):

- Di e-Rapor, guru membuka menu input nilai → **import**, memilih kelas, mata pelajaran, dan semester, lalu mengunduh **format Excel**. Format itu hanya berlaku untuk kelas, mapel, dan semester yang dipilih.
- Format harus dipakai apa adanya dan disimpan sebagai `.xlsx` atau `.xls`.
- Nilai berupa **angka 1–100** tanpa rumus (sel berisi angka biasa).
- Kolom identitas yang lazim: No, Nama, NISN, NIS, L/P. Kolom nilai bisa satu (nilai rapor) atau beberapa (sumatif per tujuan pembelajaran/lingkup materi, ASTS, ASAS), tergantung versi dan jenjang.

Jadi app **tidak menebak formatnya**, melainkan mengisi template milik guru:

1. Guru mengunduh format impor dari e-Rapor sekolahnya.
2. Di Qoreksian guru memilih file itu. App mencari baris judul, lalu menebak:
   - kolom pencocok: NISN, lalu NIS, lalu nama;
   - kolom tujuan: guru memilih sendiri kolom nilai mana yang diisi, misalnya satu kolom sumatif untuk tugas esai ini.
3. Pratinjau: siswa yang cocok, siswa di template yang tidak ada di tugas, dan siswa di tugas yang tidak ada di template. Yang tidak cocok ditampilkan, bukan dilewati diam-diam. Pencocokan nama mengabaikan huruf besar/kecil dan spasi ganda.
4. App menulis **nilai akhir sebagai bilangan bulat** (tanpa rumus) ke salinan template, menyimpannya sebagai file baru, dan **tidak mengubah sel lain** (judul, kolom tersembunyi, validasi). Siswa tanpa nilai akhir dibiarkan kosong.

Teknis: menyalin template sambil hanya mengganti nilai sel lebih aman dilakukan langsung di XML `.xlsx` (crate `zip` + `quick-xml`, keduanya sudah dipakai), karena `rust_xlsxwriter` hanya bisa membuat file baru. Template `.xls` (format lama) tidak bisa ditulis ulang dengan aman. Untuk `.xls`, app meminta guru membuka dan menyimpannya sebagai `.xlsx` dulu, atau memakai cadangan di bawah.

**Cadangan:** sheet **Rekap** punya kolom NISN, NIS, nama, dan nilai akhir dengan urutan yang bisa disalin-tempel ke template.

**Untuk diuji:** begitu ada guru yang bisa mengunduh format impor asli (setelah liburan), uji dengan file itu. Sampai saat itu dikembangkan dengan template tiruan berdasarkan uraian di atas.

### 8.6 Urutan pengerjaan

1. Model data Tugas + simpan/muat + halaman daftar tugas.
2. Tempel satu per satu + antrian (jeda, lanjutkan setelah app dibuka lagi, laptop tidak tidur).
3. Impor Excel/CSV + pemetaan kolom.
4. Rekap + review per siswa + status.
5. Ekspor rekap Excel dan saran.
6. Isi nilai akhir dengan rumus.
7. Pengaturan hapus tugas (manual/otomatis) dan daftar kelas.
8. Isi template e-Rapor (template tiruan dulu, lalu uji dengan format asli).
9. Ukur waktu satu kelas di Mac dan Windows.

Langkah 1–7 sudah dikerjakan. Langkah 8 menunggu format asli; langkah 9 menunggu tes di laptop guru.

### 8.7 Keputusan review

| Pertanyaan        | Keputusan                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------- |
| Rumus nilai akhir | Ada tombol "isi dengan rumus"; hasilnya bisa diubah per siswa.                                                |
| Template e-Rapor  | Belum ada contoh asli (guru sedang libur). Dirancang dari uraian di internet; diuji dengan format asli nanti. |
| Penyimpanan tugas | Ada pengaturan: hapus manual (default) atau otomatis.                                                         |
| Daftar kelas      | Bisa disimpan, sebagai pilihan guru.                                                                          |

## 9. Kualitas & evaluasi

- Kumpulan **esai contoh berlabel** (dinilai guru sungguhan) dalam beberapa bahasa → skrip benchmark untuk membandingkan model/prompt: selisih rata-rata dengan nilai guru, konsistensi antar-run, kecepatan per perangkat.
- Butuh bantuan kamu / guru yang kamu kenal untuk mengumpulkan contoh ini (anonim).

**Status (Desember 2026):** skrip benchmark dan dataset pertama ada di [`eval/`](../eval/README.md).
Hasil pertama ([`eval/RESULTS.md`](../eval/RESULTS.md)): AI sama persis dengan guru di sekitar 63%
skor dan selisih paling banyak 1 di 92–98%. Aturan umum di prompt dan model yang lebih besar
tidak memperbaikinya; sebagian besar selisih berasal dari tafsiran guru yang tidak tertulis di
rubrik. Langkah yang paling menjanjikan: memberi AI catatan penilaian guru per kriteria, atau
contoh jawaban yang sudah dinilai guru.

Keduanya dibuat di Fase 5 dan diukur: catatan tidak mengubah hasil (33/52), contoh dari guru
memperburuk dengan model Ringan (29/52). Pengukuran berikutnya dari statistik ketelitian yang
diekspor guru di kelas sungguhan (Januari 2027).

## 10. Alur UI (garis besar)

1. **Onboarding:** pilih bahasa UI → cek RAM → download/import model.
2. **Kelas & Tugas:** buat tugas → soal + rubrik + bahasa.
3. **Kumpulkan jawaban:** paste / file / CSV Google Forms / foto.
4. **(Foto) Verifikasi transkrip.**
5. **Nilai:** tombol "Nilai semua" → antrian berjalan, hasil muncul bertahap.
6. **Review:** tabel siswa × kriteria; klik satu siswa → esai dengan bukti yang di-highlight, alasan, saran; guru bisa ubah level/komentar.
7. **Export:** XLSX rekap nilai, PDF/teks feedback per siswa.

## 11. Struktur repo yang direncanakan

```
qoreksian/
├─ src/                 # React (Vite)
│  ├─ features/         # rubric, submissions, grading, review, export, onboarding
│  ├─ components/ui/    # shadcn (dipindah dari repo lama)
│  ├─ lib/              # llm client, parsers, db, i18n
│  └─ locales/          # id, en
├─ src-tauri/           # Rust: lifecycle llama-server, download/import model, deteksi hardware
│  └─ llama/            # llama-server per platform (diunduh saat build/CI)
├─ eval/                # dataset contoh + skrip benchmark
└─ docs/
```

**Yang dihapus dari template lama:** Next.js, Vercel AI Gateway (`@ai-sdk/gateway`, `/api/chat`, `/api/models`, model selector, README Vercel), aset `public/*.svg` Vercel, `pnpm-lock.yaml`. Komponen UI (button, card, input, select, alert, theme toggle) dan util `cn` dipakai ulang. Semua dependency diperbarui ke versi terbaru yang stabil.

## 12. Tahapan

| Fase                   | Isi                                                                                                                          | Hasil yang bisa dicoba                                |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| **0. Fondasi**         | Bersihkan template; setup Tauri 2 + Vite + React + Tailwind + bun; lint/format/test; CI GitHub Actions build Windows & macOS | App kosong yang bisa dibuka di Win/Mac                |
| **1. Inference lokal** | Sidecar llama-server, deteksi hardware, download/import model, benchmark kandidat model                                      | Model terpasang & jalan offline + layar tes kecepatan |
| **2. Inti penilaian**  | Baca/draf/tulis rubrik, input teks, mesin penilaian per kriteria, layar review, salin & ekspor Excel                         | **MVP:** periksa satu jawaban berdasarkan rubrik      |
| **3. Satu kelas**      | Tugas, impor Excel/CSV (Google Form), tempel satu per satu, antrian, rekap & review, ekspor Excel dan e-Rapor (§8)           | Nilai satu kelas sekaligus                            |
| **4. Tulisan tangan**  | Transkripsi vision + layar verifikasi; banyak file Word/PDF per siswa                                                        | Nilai dari foto dan file                              |
| **5. Output & polish** | Export XLSX/PDF, i18n, template rubrik, onboarding                                                                           | Siap diuji guru                                       |
| **6. Rilis**           | Installer, auto-update, panduan guru                                                                                         | Versi beta                                            |

**Catatan untuk Fase 6** (permintaan Desember 2026):

- Update otomatis, supaya guru tidak perlu mengunduh installer manual tiap ada versi baru.
- Wiki dipisah bahasanya: panduan guru dalam Bahasa Indonesia, panduan pengembang (halaman `Dev-*`) dalam Bahasa Inggris.
- README dirapikan dengan skill `beautify-github-readme`.
- Catatan rilis (release notes) untuk tiap versi.

**Fase 6 (Desember 2026), bagian 1:** update otomatis lewat GitHub Releases (ditandatangani, dipasang hanya setelah guru klik, tidak saat AI bekerja), catatan rilis dari `CHANGELOG.md`, versi beta pertama `0.2.0-beta.1`. Windows hanya `.exe`. Bagian 2: halaman wiki pengembang ditulis ulang dalam bahasa Inggris dengan nama baru (`Dev-Setup`, `Dev-Architecture`, `Dev-Grading-Engine`, `Dev-CI-and-Releases`), sedangkan panduan guru tetap bahasa Indonesia. README dirapikan: bahasa Indonesia dengan ringkasan bahasa Inggris, gambar pembuka SVG, dan screenshot asli dari data contoh di `assets/readme/`.

**Fase 5 (Desember 2026):** PDF feedback per siswa dan gabungan, empat template rubrik umum, panduan awal (onboarding), catatan penilaian per kriteria, kalibrasi dari nilai yang sudah diperiksa guru, dan statistik ketelitian AI yang disimpan lokal (angka saja, diekspor manual). Uji lapangan dengan guru menunggu sekolah masuk (Januari 2027), sekalian dengan Fase 4.

**Fase 4 (Desember 2026):** impor file per siswa (Word/PDF/teks/foto, banyak halaman), membaca tulisan tangan dengan AI lokal plus layar cek transkrip, dan AI online opsional (Gemini, OpenRouter, Anthropic, OpenAI-compatible) dengan tiga pilihan global: semua lokal (bawaan), online hanya untuk membaca foto, atau online untuk membaca dan menilai. Key di keychain sistem, izin per layanan yang bisa dicabut; kalau layanan online gagal, antrian dijeda dan menawarkan lanjut dengan AI lokal. Uji dengan tulisan tangan siswa asli menunggu Januari 2027.

**Urutan berikutnya** (disepakati Desember 2026): §9 ketelitian penilaian → Fase 5 (output & polish) → Fase 4 (tulisan tangan dan file per siswa, dengan pilihan AI lokal atau AI online yang mencontoh qoreksiin: lokal tetap bawaan, online dipilih sendiri dengan penjelasan risiko dan konfirmasi) → Fase 6.

## 13. Risiko & hal yang perlu diputuskan

- **Code signing (diputuskan: tidak dulu):** Windows menampilkan peringatan SmartScreen ("More info" → "Run anyway"); macOS menganggap app "rusak" sampai pengguna menjalankan `xattr -cr`. Build macOS memakai ad-hoc signing (`signingIdentity: "-"`) supaya jalan di Apple Silicon. Bisa ditinjau ulang kalau app dipakai lebih luas.
- **Akurasi model kecil** di laptop 8 GB terbatas; mitigasinya per-kriteria + JSON schema + review guru + benchmark.
- **Ukuran download model** ±3 GB; mitigasinya opsi import dari flashdisk.
- **Lisensi model** (Gemma/Qwen) harus dicek untuk distribusi ulang.
- **Etika:** app diposisikan sebagai _asisten_, bukan pengganti penilaian guru; tidak ada data yang dikirim ke internet (tanpa telemetry).

## 14. Nama aplikasi

**Qoreksian** (dari "koreksian", tumpukan kerjaan koreksi guru; huruf Q supaya unik). Identifier bundle: `id.qoreksian.app`; jangan diubah lagi setelah rilis, karena menentukan lokasi data & model di laptop guru.
