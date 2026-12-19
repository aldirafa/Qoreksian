# CI dan rilis

## CI (`.github/workflows/ci.yml`)

Jalan di setiap pull request dan push ke `main` (bisa juga dijalankan manual):

- Frontend: lint (Biome), typecheck, test (Vitest), build.
- Rust: `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test`.

## Build installers (`.github/workflows/build.yml`)

- **Manual:** tab _Actions_ → **Build installers** → _Run workflow_. Installer Windows, macOS (Apple Silicon), dan Linux tersedia sebagai _artifact_ di halaman run.
- **Rilis:** push tag `v*` (misalnya `v0.2.0`) untuk membuat **draft release** berisi semua installer. Periksa draft itu, lalu terbitkan.

## Code signing

Belum dipakai. Windows menampilkan SmartScreen; macOS butuh `xattr -cr` (lihat [Memasang Qoreksian](Memasang-Qoreksian)). Build macOS memakai ad-hoc signing (`signingIdentity: "-"`) supaya bisa jalan di Apple Silicon.

## Sebelum membuat rilis

- Naikkan versi di `package.json`, `src-tauri/Cargo.toml`, dan `src-tauri/tauri.conf.json`.
- Jalankan **Tes kecepatan** dan satu penilaian penuh di Windows dan Mac.
- Perbarui README dan wiki kalau ada fitur yang berubah.
