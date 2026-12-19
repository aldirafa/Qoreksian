# Exam Essay Helper

Aplikasi desktop untuk membantu guru **menilai jawaban esai berdasarkan rubrik**, dengan AI yang berjalan **offline** di laptop guru. Data siswa tidak pernah meninggalkan perangkat.

> **Status:** awal pengembangan (Fase 0: fondasi). Fitur penilaian belum tersedia. Lihat [rencana pengembangan](docs/PLAN.md).

_A desktop app that helps teachers grade essay answers against a rubric, using an AI model that runs fully offline. Early development; see [docs/PLAN.md](docs/PLAN.md) (Indonesian)._

## Platform

| OS                                | Format installer            |
| --------------------------------- | --------------------------- |
| Windows 10/11                     | `.exe` (NSIS), `.msi`       |
| macOS 11+ (Apple Silicon & Intel) | `.dmg`                      |
| Linux                             | `.AppImage`, `.deb`, `.rpm` |

### Membuka app yang belum di-sign

Installer belum memakai code signing, jadi sistem operasi akan memberi peringatan:

- **Windows:** saat muncul layar SmartScreen, klik **More info** → **Run anyway**.
- **macOS:** setelah app dipindah ke folder Applications, buka **Terminal** dan jalankan:

  ```sh
  xattr -cr "/Applications/Exam Essay Helper.app"
  ```

  Tanpa langkah ini macOS akan bilang app "rusak" (_damaged_). Ini hanya menghapus tanda "diunduh dari internet"; lakukan hanya untuk installer dari halaman rilis resmi repo ini.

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

Untuk Rust: `cd src-tauri && cargo fmt && cargo clippy --all-targets -- -D warnings`.

### Struktur

```
src/                React + TypeScript (Vite)
  components/ui/    komponen shadcn/ui
  i18n/             terjemahan UI (id, en)
  lib/              utilitas, tema, jembatan ke Tauri
src-tauri/          backend Rust (Tauri 2)
docs/PLAN.md        rencana & arsitektur
```

### CI

- **CI** (`.github/workflows/ci.yml`): lint, typecheck, test, build frontend; `fmt`, `clippy`, dan `test` untuk Rust.
- **Build installers** (`.github/workflows/build.yml`): jalankan manual dari tab _Actions_ untuk mendapatkan installer Windows/macOS/Linux sebagai artifact, atau push tag `v*` untuk membuat draft release.

## Lisensi

Apache-2.0. Lihat [LICENSE](LICENSE). Proyek ini awalnya berasal dari template demo Vercel AI SDK.
