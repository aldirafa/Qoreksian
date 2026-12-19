# Menyiapkan lingkungan

## Prasyarat

- [bun](https://bun.sh) 1.3+
- [Rust](https://rustup.rs) 1.92+ (stable)
- Library sistem untuk Tauri: lihat [prasyarat Tauri](https://tauri.app/start/prerequisites/). Di Ubuntu/Debian:

  ```sh
  sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev build-essential
  ```

## Perintah

```sh
bun install          # pasang dependency
bun run app:dev      # jalankan app desktop (hot reload)
bun run dev          # pratinjau UI saja di browser (http://localhost:1420), tanpa fitur desktop
bun run check        # lint (Biome) + typecheck + test (Vitest)
bun run format       # rapikan kode
bun run app:build    # buat installer untuk OS saat ini
```

Untuk Rust:

```sh
cd src-tauri
cargo fmt
cargo clippy --all-targets -- -D warnings
cargo test
```

## llama-server

`app:dev` dan `app:build` otomatis mengunduh `llama-server` resmi ke `src-tauri/llama/`. Versi dan checksum dikunci di `scripts/llama.json` (saat ini llama.cpp b13494). Untuk memakai build llama.cpp sendiri:

```sh
bun run fetch-llama --from /path/ke/llama.cpp/build/bin
```

Variabel lingkungan `QOREKSIAN_LLAMA_DIR` memaksa app memakai `llama-server` dari folder tertentu.

## Model untuk pengembangan

Cara termudah: jalankan app dan download model Ringan dari menu **Model AI**. Model tersimpan di folder data app (`models/<id>/`):

| Sistem  | Folder data                                      |
| ------- | ------------------------------------------------ |
| Windows | `%APPDATA%\id.qoreksian.app`                     |
| Mac     | `~/Library/Application Support/id.qoreksian.app` |
| Linux   | `~/.local/share/id.qoreksian.app`                |

## Test end-to-end dengan model asli

Lambat dan tidak jalan di CI:

```sh
cd src-tauri
QOREKSIAN_TEST_MODELS=/folder/berisi/file-gguf-Ringan QOREKSIAN_LLAMA_DIR=../src-tauri/llama \
  cargo test -- --ignored e2e
```

## Menguji UI di Linux tanpa layar

Berguna di server atau container:

```sh
Xvfb :99 -screen 0 1400x1000x24 &
DISPLAY=:99 QOREKSIAN_LLAMA_DIR=$PWD/src-tauri/llama ./src-tauri/target/release/qoreksian &
DISPLAY=:99 import -window root shot.png    # screenshot (ImageMagick)
```

Catatan:

- Gunakan `xdotool` untuk klik dan ketik. Untuk teks panjang atau path di dialog file, lebih aman lewat clipboard (`xclip`) lalu `ctrl+v`. Di dialog file GTK, tekan `ctrl+L` dulu supaya kolom path muncul.
- Tanpa GPU, WebKit merender dengan CPU (`llvmpipe`) dan bisa memakai ±1 core penuh selama ada animasi. Akibatnya penilaian terlihat jauh lebih lambat daripada di laptop sungguhan.
