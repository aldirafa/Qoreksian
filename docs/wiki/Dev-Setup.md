# Development setup

## Requirements

- [bun](https://bun.sh) 1.3+
- [Rust](https://rustup.rs) 1.92+ (stable)
- System libraries for Tauri: see the [Tauri prerequisites](https://tauri.app/start/prerequisites/). On Ubuntu/Debian:

  ```sh
  sudo apt install libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev libdbus-1-dev build-essential
  ```

  `libdbus-1-dev` is for the system keychain (`keyring` crate), used by the optional online AI.

## Commands

```sh
bun install          # install dependencies
bun run app:dev      # run the desktop app (hot reload)
bun run dev          # UI-only preview in the browser (http://localhost:1420), no desktop features
bun run check        # lint (Biome) + typecheck + test (Vitest)
bun run format       # format the code
bun run app:build    # build installers for the current OS (needs the updater signing key, see CI and releases)
```

Rust:

```sh
cd src-tauri
cargo fmt
cargo clippy --all-targets -- -D warnings
cargo test
```

To build the app without installers (no signing key needed): `bun run tauri build --no-bundle`.

## llama-server

`app:dev` and `app:build` download the official `llama-server` into `src-tauri/llama/`. The version and checksums are pinned in `scripts/llama.json` (currently llama.cpp b13494). To use your own llama.cpp build:

```sh
bun run fetch-llama --from /path/to/llama.cpp/build/bin
```

The environment variable `QOREKSIAN_LLAMA_DIR` makes the app use `llama-server` from a given folder.

## Models for development

The easiest way: run the app and download the Ringan (light) model from **Model AI**. Models are stored in the app data folder (`models/<id>/`):

| OS      | Data folder                                      |
| ------- | ------------------------------------------------ |
| Windows | `%APPDATA%\id.qoreksian.app`                     |
| Mac     | `~/Library/Application Support/id.qoreksian.app` |
| Linux   | `~/.local/share/id.qoreksian.app`                |

## End-to-end tests with a real model

Slow, and not run in CI:

```sh
cd src-tauri
QOREKSIAN_TEST_MODELS=/folder/with/the-Ringan-gguf QOREKSIAN_LLAMA_DIR=../src-tauri/llama \
  cargo test -- --ignored e2e
```

## Testing the UI on Linux without a display

Useful on a server or in a container:

```sh
Xvfb :99 -screen 0 1400x1000x24 &
DISPLAY=:99 QOREKSIAN_LLAMA_DIR=$PWD/src-tauri/llama ./src-tauri/target/release/qoreksian &
DISPLAY=:99 import -window root shot.png    # screenshot (ImageMagick)
```

Notes:

- Use `xdotool` to click and type. For long text or paths in a file dialog, paste through the clipboard (`xclip`, then `ctrl+v`). In the GTK file dialog, press `ctrl+L` first to show the path field.
- Without a GPU, WebKit renders on the CPU (`llvmpipe`) and can use about one full core while anything animates, so grading looks much slower than on a real laptop.
- The app UI is in Indonesian by default; start it with `LANG=id_ID.UTF-8` or switch the language in the header.
