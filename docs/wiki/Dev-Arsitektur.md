# Arsitektur

```
┌──────────────────────── Qoreksian (Tauri 2) ────────────────────────┐
│  Frontend: React 19 + TypeScript + Tailwind v4 + shadcn/ui          │
│    features/grading  → prompt, schema, cek bukti, UI penilaian      │
│    lib/api.ts        → invoke() ke command Rust                     │
│                         │                                           │
│  Backend Rust: models, engine, llm, documents, rubrics, export      │
│                         │ HTTP 127.0.0.1 + API key acak             │
│                         ▼                                           │
│  llama-server (sidecar, llama.cpp)  ← model .gguf di folder data    │
└─────────────────────────────────────────────────────────────────────┘
```

Frontend **tidak pernah** bicara langsung ke llama-server atau layanan AI online. Semua lewat command Rust; streaming memakai Tauri Channel.

AI online (opsional) juga lewat Rust: `ai.rs` mengambil API key dari keychain sistem, menambahkannya ke request, lalu mengirimnya ke layanan. Key tidak pernah sampai ke webview.

## Frontend (`src/`)

| Folder               | Isi                                                                                                                                                                                                                                                                                |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `features/home`      | Beranda                                                                                                                                                                                                                                                                            |
| `features/models`    | Halaman Model AI dan kartu mesin AI                                                                                                                                                                                                                                                |
| `features/benchmark` | Tes kecepatan                                                                                                                                                                                                                                                                      |
| `features/grading`   | Periksa jawaban: `rubric.ts` (tipe dan validasi rubrik), `prompts.ts` (prompt dan JSON schema), `grade.ts` (alur penilaian), `text-match.ts` (cek kutipan dan kata kunci), `session.tsx` (state halaman), `export.ts` (salin dan Excel), komponen UI                               |
| `features/ai`        | AI online opsional: `providers.ts` (format request tiap layanan, `strictSchema`, baca balasan, `AiError`), `settings.ts` (mode, layanan, izin; localStorage `qoreksian.onlineAi`), `client.ts` (`chat(use, …)` memilih lokal atau online), `use-ai-ready.ts`, `online-ai-card.tsx` |
| `lib`                | `api.ts` (pembungkus command), `preferences.ts` (pengaturan di localStorage), `app-state.tsx`, `errors.ts`, `theme.tsx`                                                                                                                                                            |
| `i18n/locales`       | Teks UI `id.json` dan `en.json`                                                                                                                                                                                                                                                    |
| `components/ui`      | Komponen shadcn/ui                                                                                                                                                                                                                                                                 |

## Backend (`src-tauri/src/`)

| File            | Isi                                                             |
| --------------- | --------------------------------------------------------------- |
| `catalog.rs`    | Daftar model: URL Hugging Face, revisi, ukuran, SHA-256         |
| `models.rs`     | Download (bisa dilanjutkan), import dari flashdisk, verifikasi  |
| `hardware.rs`   | Deteksi RAM, CPU, GPU, dan rekomendasi model                    |
| `engine.rs`     | Menjalankan dan menghentikan llama-server, cek GPU, memori      |
| `llm.rs`        | Meneruskan chat ke llama-server (streaming, JSON schema, batal) |
| `ai.rs`         | AI online: key di keychain, kirim request ke layanan, batal     |
| `documents.rs`  | Mengambil teks dari docx, xlsx/xls/ods, pdf, txt                |
| `sheets.rs`     | Membaca baris Excel/CSV jawaban siswa                           |
| `store.rs`      | Menyimpan rubrik, tugas, dan daftar kelas sebagai JSON          |
| `pages.rs`      | Menyimpan foto/halaman scan jawaban per tugas (JPEG)            |
| `export.rs`     | Menulis file Excel dan PDF                                      |
| `keep_awake.rs` | Menjaga laptop tidak tidur selama antrian berjalan              |
| `error.rs`      | Jenis error yang dikirim ke frontend                            |
| `lib.rs`        | Daftar command dan inisialisasi                                 |

Command yang tersedia: `app_info`, `hardware_info`, `models_list`, `models_dir`, `model_download`, `model_import`, `transfer_cancel`, `model_delete`, `engine_start`, `engine_stop`, `engine_status`, `engine_log`, `engine_available`, `llm_chat`, `llm_cancel`, `document_text`, `rubrics_list`, `rubric_save`, `rubric_delete`, `tasks_list`, `task_save`, `task_delete`, `classes_list`, `class_save`, `class_delete`, `sheet_rows`, `keep_awake`, `export_xlsx`, `save_pdf`, `page_save`, `page_load`, `pages_prune`, `picked_file`, `ai_key_status`, `ai_key_save`, `ai_key_delete`, `ai_send`, `ai_cancel`.

`ai_send` hanya menerima URL milik layanan yang dipilih (Gemini, OpenRouter, Anthropic), atau untuk OpenAI-compatible: `https://`, atau `http://` ke `localhost`/`127.0.0.1`/`::1`. Header yang boleh ditambahkan frontend dibatasi (`anthropic-version`, `anthropic-beta`, `http-referer`, `x-title`). Keychain memakai crate `keyring` (service `id.qoreksian.app`); di Linux butuh Secret Service (GNOME Keyring/KWallet), dan CI memasang `libdbus-1-dev`.

`save_pdf` dan `page_save` menerima byte mentah (bukan array JSON) dengan path atau id di header, `page_load` dan `picked_file` mengembalikan byte mentah (`tauri::ipc::Response`).

## Mesin AI (llama-server)

- Dibundel sebagai resource Tauri: Vulkan untuk Windows dan Linux, Metal untuk Mac (arm64).
- Dijalankan dengan `--host 127.0.0.1`, port acak, API key acak (lewat env), `--offline`, `--reasoning off`, `--parallel 1`, `--ctx-size 8192`.
- Mati bersama app. Kalau app crash: di Linux server langsung mati (PDEATHSIG); di Windows dan Mac, server yatim dimatikan saat app dibuka lagi (PID file).
- **Cek GPU:** setelah dimuat di GPU, model diminta menyalin satu kalimat dari esai contoh. Kalau salah, mode Otomatis memuat ulang di CPU. Hasilnya disimpan di `gpu-checks.json` per GPU + model.
- **Jaring pengaman:** kalau output di GPU berisi karakter yang sama ≥ 12× berturut-turut ("GGGG…") atau server error di tengah streaming, jawaban dibuang dan app pindah ke CPU.
- **Memori** yang ditampilkan: Linux `RssAnon`, Windows `PrivateUsage`, Mac RSS; minimal sebesar file model.

## Data di laptop guru

Semua di folder data app (`id.qoreksian.app`):

```
models/<id>/        file .gguf model
rubrics/<id>.json   rubrik tersimpan
gpu-checks.json     hasil cek GPU
llama-server.pid    PID server yang sedang jalan
```

Pengaturan UI (bahasa, tema, gaya feedback, sapaan, dll.) disimpan di localStorage webview.

**Jangan ubah identifier `id.qoreksian.app`** setelah rilis; identifier menentukan lokasi data dan model.
