/**
 * Prints the release notes for one version: its section of CHANGELOG.md, then a `---`
 * line and the installation notes. The app shows only the part above `---`.
 *
 *   bun scripts/release-notes.ts            # version from package.json
 *   bun scripts/release-notes.ts --tag v0.2.0-beta.1
 *
 * With --tag, fails when the tag does not match package.json, so a release can never
 * carry installers of another version.
 */
import { readFileSync } from "node:fs";
import pkg from "../package.json" with { type: "json" };

export const INSTALL_NOTES = `---

Installer belum ditandatangani (code signing).

- **Windows**: kalau muncul peringatan SmartScreen, klik "More info" lalu "Run anyway".
- **macOS** (Apple Silicon): pindahkan app ke Applications, lalu jalankan \`xattr -cr "/Applications/Qoreksian.app"\` di Terminal.
- **Linux**: \`.AppImage\` bisa update otomatis; \`.deb\`/\`.rpm\` dipasang ulang manual.

Panduan lengkap: https://github.com/aldirafa/Qoreksian/wiki`;

/** The body of `## [version]` in a changelog, without its heading; null when missing. */
export function changelogSection(changelog: string, version: string): string | null {
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith("## "));
  const body = (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
  return body || null;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const tagAt = args.indexOf("--tag");
  const tag = tagAt >= 0 ? args[tagAt + 1] : undefined;
  const version = pkg.version;
  if (tag !== undefined && tag !== `v${version}`) {
    console.error(
      `Tag ${tag} does not match package.json version ${version} (expected v${version}).`,
    );
    process.exit(1);
  }
  const changelog = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8");
  const section = changelogSection(changelog, version);
  if (!section) {
    console.error(`CHANGELOG.md has no "## [${version}]" section.`);
    process.exit(1);
  }
  console.log(`${section}\n\n${INSTALL_NOTES}`);
}
