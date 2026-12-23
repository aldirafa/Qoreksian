# CI dan rilis

## CI (`.github/workflows/ci.yml`)

Jalan di setiap pull request dan push ke `main` (bisa juga dijalankan manual):

- Frontend: lint (Biome), typecheck, test (Vitest), build.
- Rust: `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test`.

## Build installers (`.github/workflows/build.yml`)

- **Manual:** tab _Actions_ → **Build installers** → _Run workflow_. Installer Windows, macOS (Apple Silicon), dan Linux tersedia sebagai _artifact_ di halaman run.
- **Rilis:** push tag `v*` (misalnya `v0.2.0-beta.1`) untuk membuat **draft release** berisi semua installer, file update yang ditandatangani, dan `latest.json`. Periksa draft itu, lalu terbitkan.
- Isi rilis diambil dari bagian versi itu di [`CHANGELOG.md`](https://github.com/aldirafa/qoreksian/blob/main/CHANGELOG.md) oleh `scripts/release-notes.ts`, ditambah catatan pemasangan di bawah garis `---`. Build gagal kalau tag tidak sama dengan versi di `package.json` atau bagian changelog-nya belum ada.
- Rilis **tidak** ditandai _pre-release_, karena app mencari update di `releases/latest`, yang melewati pre-release dan draft. Status beta terlihat dari nomor versinya.
- Windows hanya membuat installer NSIS (`.exe`; `src-tauri/tauri.windows.conf.json`): MSI tidak menerima versi seperti `0.2.0-beta.1`.

## Update otomatis

App memakai plugin updater Tauri. Saat dibuka (bukan di mode dev), app mengunduh `https://github.com/aldirafa/Qoreksian/releases/latest/download/latest.json`. Kalau versinya lebih baru, muncul banner dengan catatan rilis (bagian di atas `---`) dan tombol **Pasang dan mulai ulang**. Tombol mati selama AI bekerja. Sebelum memasang, mesin AI dimatikan supaya file llama-server tidak terkunci di Windows. Kode: `src/features/update/`.

- File update ditandatangani dengan kunci minisign. Kunci publik ada di `plugins.updater.pubkey` (`tauri.conf.json`); app menolak update yang tanda tangannya tidak cocok.
- Kunci rahasia dan kata sandinya disimpan sebagai _secret_ repo: `TAURI_SIGNING_PRIVATE_KEY` dan `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Tanpa keduanya, workflow build gagal. **Simpan cadangannya di tempat aman**: kalau hilang, versi yang sudah terpasang tidak bisa diupdate lagi dan guru harus memasang ulang manual.
- Yang bisa update otomatis: Windows `.exe`, macOS `.app`, Linux `.AppImage`. `.deb` dan `.rpm` dipasang ulang manual.
- Uji lokal: build dua AppImage dengan `--config` yang mengarahkan `endpoints` ke server lokal (`dangerousInsecureTransportProtocol: true`), sajikan `latest.json` versi kedua, lalu buka versi pertama.

## Code signing

Belum dipakai. Windows menampilkan SmartScreen; macOS butuh `xattr -cr` (lihat [Memasang Qoreksian](Memasang-Qoreksian)). Build macOS memakai ad-hoc signing (`signingIdentity: "-"`) supaya bisa jalan di Apple Silicon.

## Sebelum membuat rilis

- Naikkan versi di `package.json` dan `src-tauri/Cargo.toml` (`tauri.conf.json` membaca versi dari `package.json`).
- Pindahkan isi `## [Belum dirilis]` di `CHANGELOG.md` ke bagian `## [versi]` baru. Tulis untuk guru: teks ini tampil di app saat update.
- Jalankan **Tes kecepatan** dan satu penilaian penuh di Windows dan Mac.
- Perbarui README dan wiki kalau ada fitur yang berubah.
