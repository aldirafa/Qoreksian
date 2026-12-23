# Benchmark penilaian

Membandingkan skor AI dengan skor guru, memakai prompt dan skema yang sama persis dengan app
(`src/features/grading/`). Dipakai untuk mengukur perubahan prompt atau model sebelum masuk app.

## Data

Satu folder per soal di `eval/data/<nama>/`:

- `task.json`: soal, bahasa, gaya feedback, sapaan, dan rubrik (format `Rubric` app).
- `answers.json`: satu entri per siswa:
  - `answer`: jawaban siswa;
  - `teacher`: skor guru per kriteria (id kriteria → skor), atau `null` kalau guru belum menilai;
  - `teacherNote`: catatan guru, opsional;
  - `previousAi`: skor AI dari penilaian sebelumnya (misalnya tes di laptop guru), opsional, sebagai pembanding.

Semua nama siswa di data ini fiktif.

### `simpati-antipati`

30 jawaban soal "Analisis bagaimana fenomena yang semula memunculkan simpati publik berubah menjadi
antipati publik", rubrik 4 kriteria × 4 level (dibuat dengan AI, berpatokan AO3 Cambridge 9699).
Guru menilai 13 siswa: yang diperkirakan paling bagus dan yang paling kurang, jadi jawaban "sedang"
masih sedikit. `previousAi` adalah hasil Ringan (Qwen3.5 4B) di laptop Windows, gaya Lengkap.

## Menjalankan

Jalankan llama-server seperti app menjalankannya (CPU, satu antrian, tanpa _thinking_):

```sh
src-tauri/llama/llama-server --model <file .gguf> --host 127.0.0.1 --port 8090 \
  --ctx-size 8192 --parallel 1 --reasoning off --no-webui --cache-ram 0 --offline --device none
```

File model ada di folder data app (`models/<id>/`, lihat wiki Memasang Model AI). Lalu:

```sh
bun eval/grade.ts --data eval/data/simpati-antipati --url http://127.0.0.1:8090 \
  --label sesudah --out hasil.json > laporan.md
```

- Tanpa `--all`, hanya jawaban yang punya skor guru yang dinilai.
- `--style ringkas|lengkap` mengganti gaya dari `task.json`.
- `--notes` memakai catatan penilaian guru dari `notes.json` (id kriteria → teks).
- `--examples` memberi AI sampai 2 jawaban lain yang dinilai guru per kriteria, seperti opsi "Belajar dari nilai yang sudah saya periksa" di app (siswa tidak pernah melihat jawabannya sendiri).
- `--resume` melanjutkan putaran yang terhenti (dengan `--out` yang sama).
- `--report hasil.json` menulis ulang laporan dari hasil yang tersimpan, tanpa menilai lagi.

Laporan berisi, per kriteria: berapa skor yang sama persis dengan guru, yang selisihnya paling
banyak 1, rata-rata selisih, dan kecenderungan AI (positif berarti AI lebih murah hati), plus
daftar skor yang selisihnya 2 atau lebih.

Di CPU 4 core, satu putaran 13 siswa × 4 kriteria gaya Lengkap memakan sekitar satu jam.

## Membaca tulisan tangan

`eval/transcribe.ts` membaca foto jawaban dengan prompt app (`src/features/tasks/transcribe.ts`)
dan membandingkannya dengan teks yang sebenarnya ditulis.

Data di `eval/data/<nama>/`: foto (`.jpg`) dan `truth.json`, satu entri per jawaban:
`{ nis, pages: [nama file foto, urut halaman], text }`.

### `tulisan-tangan-sintetis`

Sementara foto asli belum ada: 5 jawaban dari `simpati-antipati` (6 halaman), ditulis dengan
font tulisan tangan dari Google Fonts (OFL) di kertas bergaris, lalu dimiringkan, diberi
bayangan, dan dikaburkan seperti foto HP. Ada 5 salah eja yang sengaja dimasukkan
(`sehinga`, `masarakat`, dst.); transkrip yang baik tetap menyalinnya. Dibuat ulang dengan:

```sh
python3 eval/handwriting/make_samples.py <folder font> eval/data/tulisan-tangan-sintetis
```

Tulisan dari font jauh lebih rapi daripada tulisan siswa sungguhan, jadi hasilnya batas atas.

### Menjalankan

llama-server harus dijalankan dengan file `--mmproj` model (pembaca gambar), dan di CPU juga
`--no-mmproj-offload`:

```sh
src-tauri/llama/llama-server --model <file .gguf> --mmproj <file mmproj .gguf> \
  --host 127.0.0.1 --port 8090 --ctx-size 8192 --parallel 1 --reasoning off --no-webui \
  --cache-ram 0 --offline --device none --no-mmproj-offload
bun eval/transcribe.ts --data eval/data/tulisan-tangan-sintetis --url http://127.0.0.1:8090 \
  --label Ringan --out hasil.json > laporan.md
```

- `--side 1280` mengganti ukuran gambar yang dikirim (bawaan sama dengan app).
- `--report hasil.json` menulis ulang laporan tanpa membaca lagi.

Laporan berisi salah kata (WER) dan salah huruf (CER) per jawaban, berapa salah eja siswa yang
tetap disalin, jumlah `[?]`, dan waktu per halaman.

## Hasil

Lihat [`RESULTS.md`](RESULTS.md).
