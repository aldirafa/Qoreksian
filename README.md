# Qoreksian

Aplikasi desktop untuk membantu guru **menilai jawaban esai berdasarkan rubrik**, dengan AI yang berjalan **offline** di laptop guru. Data siswa tidak pernah meninggalkan perangkat.

> **Status:** uji coba (Fase 2). App bisa memeriksa **satu jawaban** esai dengan rubrik guru: baca rubrik dari Word/Excel/PDF, usulan level, skor, alasan, dan saran per kriteria, lalu salin atau ekspor ke Excel. Fase 3 menambah **penilaian satu kelas**: impor jawaban dari Excel/CSV, antrian yang bisa dijeda dan dilanjutkan, rekap, nilai akhir dengan rumus, dan ekspor rekap Excel. Pengisian template e-Rapor menyusul. Lihat [rencana pengembangan](docs/PLAN.md).
>
> **Panduan guru dan pengembang:** [wiki](https://github.com/aldirafa/qoreksian/wiki). Sumbernya ada di [`docs/wiki/`](docs/wiki) dan disalin ke wiki otomatis saat `main` berubah.

_A desktop app that helps teachers grade essay answers against a rubric, using an AI model that runs fully offline. In testing; see [docs/PLAN.md](docs/PLAN.md) and the [wiki](https://github.com/aldirafa/qoreksian/wiki) (Indonesian)._

## Platform

| OS                          | Format installer            |
| --------------------------- | --------------------------- |
| Windows 10/11               | `.exe` (NSIS)               |
| macOS 13.3+ (Apple Silicon) | `.dmg`                      |
| Linux                       | `.AppImage`, `.deb`, `.rpm` |

### Membuka app yang belum di-sign

Installer belum memakai code signing, jadi sistem operasi akan memberi peringatan:

- **Windows:** saat muncul layar SmartScreen, klik **More info** → **Run anyway**.
- **macOS:** setelah app dipindah ke folder Applications, buka **Terminal** dan jalankan:

  ```sh
  xattr -cr "/Applications/Qoreksian.app"
  ```

  Tanpa langkah ini macOS akan bilang app "rusak" (_damaged_). Ini hanya menghapus tanda "diunduh dari internet"; lakukan hanya untuk installer dari halaman rilis resmi repo ini.

## Model AI

Saat pertama dipakai, guru memasang salah satu model (sekali saja, lalu bisa offline):

| Pilihan     | Model               | Ukuran | Untuk             |
| ----------- | ------------------- | ------ | ----------------- |
| **Ringan**  | Qwen3.5 4B (Q4_K_M) | 3,2 GB | Laptop RAM 8 GB   |
| **Standar** | Gemma 4 12B (Q4_0)  | 6,9 GB | Laptop RAM 16 GB+ |

Dua cara memasang: **download** langsung dari Hugging Face (bisa dilanjutkan kalau terputus), atau **dari flashdisk**: salin isi folder model dari laptop lain (tombol "Buka folder model"), lalu pilih file/folder itu di laptop tujuan. Setiap file dicek SHA-256-nya, jadi file rusak atau palsu ditolak.

Engine-nya [llama.cpp](https://github.com/ggml-org/llama.cpp) (`llama-server`), memakai GPU bila ada: Vulkan di Windows/Linux (termasuk GPU terintegrasi Intel/AMD), Metal di Mac. Server hanya mendengarkan di `127.0.0.1` dengan kunci acak dan berjalan dengan `--offline`.

## Pengembangan

### Prasyarat

- [bun](https://bun.sh) 1.3+
- [Rust](https://rustup.rs) 1.92+ (stable)
- Library sistem untuk Tauri: lihat [prasyarat Tauri](https://tauri.app/start/prerequisites/). Di Ubuntu/Debian:

  ```sh
  sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev build-essential
  ```

### Perintah

```sh
bun install          # pasang dependency
bun run app:dev      # jalankan app desktop (hot reload)
bun run dev          # pratinjau UI saja di browser (http://localhost:1420), tanpa fitur desktop
bun run check        # lint + typecheck + test
bun run format       # rapikan kode (Biome)
bun run app:build    # buat installer untuk OS saat ini
```

`app:dev` dan `app:build` otomatis mengunduh `llama-server` resmi (versi dikunci di `scripts/llama.json`) ke `src-tauri/llama/`. Untuk memakai build llama.cpp sendiri: `bun run fetch-llama --from /path/ke/llama.cpp/build/bin`.

Test end-to-end dengan model asli (lambat, tidak jalan di CI):

```sh
cd src-tauri
QOREKSIAN_TEST_MODELS=/folder/berisi/file-gguf-Ringan QOREKSIAN_LLAMA_DIR=../src-tauri/llama \
  cargo test -- --ignored e2e
```

Untuk Rust: `cd src-tauri && cargo fmt && cargo clippy --all-targets -- -D warnings`.

### Struktur

```
src/                React + TypeScript (Vite)
  components/ui/    komponen shadcn/ui
  i18n/             terjemahan UI (id, en)
  features/         halaman: home, grading (periksa jawaban, rubrik), models (model & mesin AI), benchmark
  lib/              API ke Rust, state, format, tema
src-tauri/          backend Rust (Tauri 2)
  src/catalog.rs    daftar model (URL, ukuran, SHA-256)
  src/models.rs     download (resume), import flashdisk, verifikasi
  src/engine.rs     menjalankan llama-server
  src/llm.rs        meneruskan chat (streaming, JSON schema)
  src/documents.rs  teks dari docx/xlsx/pdf (untuk rubrik)
  src/rubrics.rs    menyimpan rubrik
  src/export.rs     ekspor Excel
  llama/            llama-server (diunduh saat build)
scripts/            fetch-llama.ts
docs/PLAN.md        rencana & arsitektur
docs/wiki/          sumber wiki (panduan guru & pengembang)
```

### CI

- **CI** (`.github/workflows/ci.yml`): lint, typecheck, test, build frontend; `fmt`, `clippy`, dan `test` untuk Rust.
- **Build installers** (`.github/workflows/build.yml`): jalankan manual dari tab _Actions_ untuk mendapatkan installer Windows/macOS/Linux sebagai artifact, atau push tag `v*` untuk membuat draft release.
- **Sync wiki** (`.github/workflows/wiki.yml`): menyalin `docs/wiki/` ke wiki GitHub setiap kali `main` mengubahnya.

## Lisensi

Apache-2.0. Lihat [LICENSE](LICENSE). Proyek ini awalnya berasal dari template demo Vercel AI SDK.
