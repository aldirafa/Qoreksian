# CI and releases

## CI (`.github/workflows/ci.yml`)

Runs on every pull request and push to `main` (can also be run by hand):

- Frontend: lint (Biome), typecheck, test (Vitest), build.
- Rust: `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test`.

## Build installers (`.github/workflows/build.yml`)

- **Manual:** _Actions_ tab → **Build installers** → _Run workflow_. Windows, macOS (Apple Silicon) and Linux installers are attached to the run as artifacts.
- **Release:** push a `v*` tag (for example `v0.2.0-beta.1`) to create a **draft release** with all installers, the signed update bundles and `latest.json`. Check the draft, then publish it.
- The release text is the version's section of [`CHANGELOG.md`](https://github.com/aldirafa/qoreksian/blob/main/CHANGELOG.md), taken by `scripts/release-notes.ts`, plus installation notes below a `---` line. The build fails when the tag does not match the version in `package.json` or the changelog has no section for it.
- Releases are **not** marked as pre-releases, because the app looks for updates at `releases/latest`, which skips pre-releases and drafts. The version number shows that it is a beta.
- Windows builds only the NSIS installer (`.exe`; `src-tauri/tauri.windows.conf.json`): MSI does not accept versions such as `0.2.0-beta.1`.

## Automatic updates

The app uses the Tauri updater plugin. When it opens (not in dev mode), it fetches `https://github.com/aldirafa/Qoreksian/releases/latest/download/latest.json`. If that version is newer, a banner shows the release notes (the part above `---`) and an **Install and restart** button, which is disabled while the AI is working. Before installing, the AI engine is stopped so llama-server does not lock files on Windows. Code: `src/features/update/`.

- Update bundles are signed with a minisign key. The public key is `plugins.updater.pubkey` in `tauri.conf.json`; the app refuses an update whose signature does not match.
- The private key and its password are repository secrets: `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Without them the build workflow fails. **Keep a backup somewhere safe**: if the key is lost, installed copies can no longer be updated and teachers have to reinstall by hand.
- Updates install automatically for the Windows `.exe`, macOS `.app` and Linux `.AppImage`. `.deb` and `.rpm` are updated by installing the new package.
- Local test: build two AppImages with a `--config` that points `endpoints` at a local server (`dangerousInsecureTransportProtocol: true`), serve the second version's `latest.json`, then open the first.

## Code signing

Not used yet. Windows shows SmartScreen; macOS needs `xattr -cr` (see [Memasang Qoreksian](Memasang-Qoreksian)). macOS builds use ad-hoc signing (`signingIdentity: "-"`) so they run on Apple Silicon.

## Before a release

- Bump the version in `package.json` and `src-tauri/Cargo.toml` (`tauri.conf.json` reads the version from `package.json`).
- Move the `## [Belum dirilis]` (unreleased) section of `CHANGELOG.md` into a new `## [version]` section. Write it for teachers, in Indonesian: the app shows this text when it offers the update.
- Run the speed test (**Tes kecepatan**) and one full grading run on Windows and Mac.
- Update the README and wiki when features change.
