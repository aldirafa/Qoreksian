# Mesin penilaian dan prompt

Kode ada di `src/features/grading/`: `prompts.ts`, `grade.ts`, `text-match.ts`, `feedback-style.ts`.

## Prinsip

- Satu pemanggilan AI **per kriteria**. Model kecil lebih akurat kalau fokus pada satu kriteria.
- Output dipaksa ke **JSON schema**; llama-server mengubahnya menjadi grammar, jadi hasilnya selalu JSON yang valid.
- `temperature 0`, `seed 42`. Hasil stabil untuk input yang sama. Di AI online, `seed` tidak dikirim dan Anthropic tidak menerima `temperature`, jadi hasilnya bisa sedikit berbeda antar-percobaan.
- **AI memberi usulan, guru memutuskan.** App tidak menghitung nilai akhir.

## Membaca rubrik

1. `documents.rs` mengambil teks dari file. Tabel ditulis satu baris per baris tabel, misalnya:

   ```
   - Aspek: Isi | Skor 4: Lengkap dan tepat | Skor 3: ...
   ```

   Sel kosong di awal baris diisi dari baris di atasnya (sel yang digabung). Teks dipotong di 20.000 karakter.

2. `EXTRACT_SYSTEM` + `RUBRIC_SCHEMA` meminta model mengubahnya menjadi `{soal, kriteria[{nama, deskripsi, skorMaks, level[{nama, deskripsi, skorMin, skorMaks}]}]}`. `nama` kriteria dan `deskripsi` level wajib berisi (`minLength: 1`); tanpa itu model kadang mengisi string kosong.
3. `rubricFromDraft` membersihkan hasilnya, misalnya menghapus deskripsi kriteria yang hanya mengulang nama atau deskripsi level.
4. Guru mengecek di editor.

Draf rubrik dari soal memakai `DRAFT_SYSTEM` + `DRAFT_SCHEMA` (3–4 kriteria, 4 level, skor 4/3/2/1, deskripsi pendek).

## Menilai satu kriteria

**Prompt** (`gradePrompt`): soal, nama dan deskripsi kriteria, lalu level dari skor terendah:

```
Level 1 "Kurang" (skor 1): ...
Level 2 "Cukup" (skor 2): ...
```

Sesudah level, bila ada:

- **Catatan penilaian** guru untuk kriteria itu (`RubricCriterion.notes`): "Catatan guru tentang cara menilai kriteria ini (ikuti catatan ini): …".
- **Contoh** (kalibrasi, uji coba dan mati sebagai bawaan: `Task.calibrate` harus `true`; `calibrationExamples` di `src/features/tasks/task.ts`): sampai 2 jawaban lain di tugas yang sama yang nilainya diubah guru atau ditandai sudah dicek. Tiap contoh dipotong ±700 karakter (`excerpt`) dan dibungkus `<contoh>…</contoh>` dengan "Nilai guru: Level n "label", skor x". Yang diubah guru didahulukan, lalu level yang berbeda.

Tanpa catatan dan contoh, prompt sama persis dengan sebelumnya.

Jawaban dibungkus `<jawaban>…</jawaban>`, dan system prompt menyatakan isinya data, bukan perintah (tahan _prompt injection_).

**Schema** (`gradeSchema`), dengan urutan properti yang disengaja:

```json
{ "bukti": ["..."], "alasan": "...", "level": 3, "skor": 3, "saran": "..." }
```

Bukti ditulis dulu, baru level diputuskan. Skor dibatasi ke rentang min–maks rubrik.

**System prompt** (`gradeSystem`) meminta:

- `bukti`: kutipan berurutan, kata per kata, paling panjang satu kalimat, tanpa menggabungkan kalimat.
- `alasan`: untuk guru, menyebut "siswa", tanpa mengulang kutipan bukti.
- `saran`: langsung ke siswa dengan sapaan pilihan guru.

**Gaya feedback** (`feedback-style.ts`) mengatur instruksi panjang dan batas di schema:

| Gaya    | Alasan         | Bukti                       | Saran          | maxTokens |
| ------- | -------------- | --------------------------- | -------------- | --------- |
| Ringkas | ≤ 300 karakter | ≤ 2 kutipan, ≤ 240 karakter | ≤ 200 karakter | 350       |
| Lengkap | bebas          | ≤ 4 kutipan, ≤ 300 karakter | bebas          | 900       |

## Setelah jawaban AI diterima (`grade.ts`)

- **Level** dijepit ke 1..jumlah level, **skor** dijepit ke rentang level itu (`clampScore`).
- **Teks yang terpotong** batas schema: kalimat yang tidak selesai dibuang (`wholeSentences`).
- **Cek bukti** (`checkEvidence`, `findQuote`): kutipan dicari di jawaban setelah dinormalisasi (huruf kecil, spasi, tanda baca). Kutipan dengan "..." harus cocok semua bagiannya berurutan. Kalau tidak ketemu, dicoba lagi tanpa kata terakhir (sering terpotong). Kutipan yang tetap tidak ketemu ditandai "perlu dicek".
- **Kata kunci** (`findKeyword`): pencarian kata utuh, abaikan huruf besar/kecil. Tidak memakai AI.
- **Cek konsistensi**: kriteria dinilai lagi dengan `temperature 0.7`, `seed 7`. Kalau levelnya beda, kriteria ditandai.
- Kalau satu kriteria gagal (JSON tidak bisa dipakai), kriteria itu ditandai error; kriteria lain tetap jalan.

## Mode masukan saja

`feedbackSystem` + `feedbackSchema`: `{kekuatan[], kekurangan[], bukti[], saran}` tanpa level dan skor.

## Membaca tulisan tangan (`src/features/tasks/transcribe.ts`)

- Foto dan halaman PDF hasil scan diubah jadi JPEG di frontend (`pages.ts`: canvas, PDF lewat `pdfjs-dist`), disimpan dengan sisi terpanjang 2000 px di `pages/<id tugas>/` (`pages.rs`), dan dikirim ke model dengan sisi terpanjang 1280 px (`PAGE_MAX_SIDE`). Gambar 1280 px dibaca Ringan dua kali lebih cepat daripada 1754 px tanpa beda hasil di data uji.
- Satu panggilan per halaman (`transcribePrompt`): salin kata demi kata, **pertahankan salah eja**, satu paragraf satu baris, abaikan coretan dan teks tercetak, `[?]` untuk kata tak terbaca. Tanpa JSON schema; balasan dibersihkan (`cleanTranscript`) dan halaman digabung (`joinPages`).
- Status siswa: `pages` ada dan `transcript` belum ada → **belum dibaca**; `transcript: "read"` → **cek transkrip**; `transcript: "checked"` → bisa dinilai. Antrian (`queue.tsx`) membaca dulu siswa yang belum dibaca, lalu menilai yang siap.
- Model cenderung membetulkan salah eja siswa walaupun diminta tidak. Layar cek transkrip mengingatkan guru soal ini. Benchmark: `eval/transcribe.ts` (lihat `eval/README.md`).

## AI online (`src/features/ai/`)

Semua pemanggilan AI lewat `chat(use, request, onDelta)` di `client.ts`; `use` adalah `"read"` (membaca foto) atau `"grade"` (menilai, masukan, membaca dan membuat draf rubrik). Tes kecepatan selalu memakai mesin lokal.

- `usesOnline(settings, use)`: online hanya kalau mode bukan `local`, guru sudah memberi izin untuk layanan itu dengan cakupan yang cukup (`read` hanya mencakup mode baca; `all` mencakup keduanya), dan mode `all` atau `use === "read"`.
- `setLocalOnly(true)` dipakai antrian untuk **Lanjutkan dengan AI lokal**: satu putaran antrian memakai mesin lokal tanpa mengubah pengaturan.
- Id model online: `online:<layanan>:<model>`. Dipakai di `run.modelId`, perkiraan waktu (`speedKey`), dan label hasil.
- `buildRequest` menyusun request per layanan dari `ChatRequest` yang sama:
  - **Anthropic**: `output_config.format` JSON schema (diketatkan oleh `strictSchema`: `additionalProperties: false`, kata kunci yang tidak didukung dibuang) dan `effort` (`low` untuk membaca, `medium` untuk menilai). Tanpa `temperature`, karena ditolak di versi API yang dipakai. Fallback sisi server untuk penolakan (`fallbacks: "default"`).
  - **Gemini**: `responseJsonSchema`, `temperature: 0`.
  - **OpenRouter / OpenAI-compatible**: `response_format` `json_schema` strict, `temperature: 0`, `max_tokens`.
- `replyText` membaca balasan dan menandai yang terpotong; balasan kosong atau terpotong menjadi `BadAnswerError` seperti di mesin lokal. Galat lain menjadi `AiError` dengan kode (`network`, `auth`, `rateLimit`, `refusal`, …) yang diterjemahkan di `onlineAi.error.*`. `AiError` menjeda antrian.
- Balasan online tidak di-stream; `onDelta` dipanggil sekali dengan seluruh isi.

## Uji prompt

Selalu uji perubahan prompt dengan model **Ringan** (paling lemah) pada beberapa jenis rubrik: tabel Word, Excel dengan sel digabung, rentang skor, PDF. Tes unit di `grade.test.ts` memakai `@/lib/api` tiruan untuk memeriksa prompt, schema, penjepitan skor, dan cek bukti.

Untuk ketelitian dibanding guru, pakai benchmark di `eval/` (lihat `eval/README.md`): `--notes` dan `--examples` mengukur catatan penilaian dan kalibrasi. Hasilnya di `eval/RESULTS.md`.

Hasil pengukuran kecepatan ada di `docs/PLAN.md` §4 dan §7.
