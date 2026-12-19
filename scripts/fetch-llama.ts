/**
 * Puts the llama.cpp server (`llama-server` + its shared libraries) into src-tauri/llama/,
 * which Tauri bundles as a resource.
 *
 *   bun scripts/fetch-llama.ts                 # official release for this OS (pinned in llama.json)
 *   bun scripts/fetch-llama.ts --target <triple>
 *   bun scripts/fetch-llama.ts --from <dir>    # use a local llama.cpp build (build/bin)
 *   bun scripts/fetch-llama.ts --force         # re-download even if up to date
 *
 * Runs automatically before `tauri dev` / `tauri build` (TAURI_ENV_TARGET_TRIPLE picks the target).
 * Windows uses the Vulkan build (works on Intel/AMD integrated GPUs, falls back to CPU),
 * macOS the Metal build (Apple Silicon only), Linux the Vulkan build.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import config from "./llama.json" with { type: "json" };

const root = join(dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const outDir = join(root, "src-tauri", "llama");
const cacheDir = join(root, "node_modules", ".cache", "llama");
const KEEP = ["README.md"];
const LOCAL = "local build";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

function platformKey(triple: string | undefined): keyof typeof config.assets {
  const t = triple ?? `${process.arch}-${process.platform}`;
  if (/windows|win32/.test(t) && /x86_64|x64/.test(t)) return "windows-x64";
  if (/apple|darwin/.test(t) && /aarch64|arm64/.test(t)) return "macos-arm64";
  if (/linux/.test(t) && /x86_64|x64/.test(t)) return "linux-x64";
  throw new Error(
    `No prebuilt llama.cpp server for "${t}". Build llama.cpp yourself and pass --from <dir>.`,
  );
}

const isRuntimeFile = (name: string) =>
  /^llama-server(\.exe)?$/.test(name) ||
  /\.(dll|dylib)$/.test(name) ||
  /\.so(\.\d+)*$/.test(name) ||
  isLicense(name);

const isLicense = (name: string) => /^LICENSE([-.].*)?$/i.test(name) && !/\.(c|cpp|h)$/i.test(name);

/**
 * Linux archives ship each library three times (libx.so -> libx.so.1 -> libx.so.1.2.3).
 * Keep only what the loader asks for, the soname (libx.so.1), as a real file.
 */
function pickFiles(dir: string): string[] {
  const names = readdirSync(dir).filter((n) => isRuntimeFile(n) && statSync(join(dir, n)).isFile());
  const isLink = (n: string) => lstatSync(join(dir, n)).isSymbolicLink();
  const soname = (n: string) => n.match(/^(.*\.so\.\d+)\.\d+/)?.[1];
  return names.filter((n) => {
    // Release archives ship the other llama tools as shared libraries too; only the server's is needed.
    if (/llama-[a-z-]+-impl\./.test(n) && !/llama-server-impl\./.test(n)) return false;
    if (/\.so$/.test(n) && isLink(n)) return false;
    const s = soname(n);
    if (s && names.includes(s)) return false;
    return true;
  });
}

function findServerDir(dir: string): string | undefined {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isFile() && /^llama-server(\.exe)?$/.test(entry.name)) return dir;
    if (entry.isDirectory()) {
      const found = findServerDir(p);
      if (found) return found;
    }
  }
  return undefined;
}

function install(fromDir: string, version: string) {
  for (const name of existsSync(outDir) ? readdirSync(outDir) : []) {
    if (!KEEP.includes(name)) rmSync(join(outDir, name), { recursive: true, force: true });
  }
  mkdirSync(outDir, { recursive: true });
  const files = pickFiles(fromDir);
  // Licenses may sit one level up in a release archive.
  for (const n of readdirSync(dirname(fromDir)).filter(isLicense)) {
    copyFileSync(join(dirname(fromDir), n), join(outDir, n));
  }
  for (const n of files) copyFileSync(join(fromDir, n), join(outDir, n));
  writeFileSync(join(outDir, "VERSION"), `${version}\n`);
  console.log(`llama.cpp ${version}: installed ${files.length} files into ${outDir}`);
}

async function expectedDigest(asset: string): Promise<string | undefined> {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
  const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await fetch(
      `https://api.github.com/repos/${config.repo}/releases/tags/${config.tag}`,
      { headers },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const release = (await res.json()) as { assets: { name: string; digest?: string }[] };
    return release.assets.find((a) => a.name === asset)?.digest?.replace(/^sha256:/, "");
  } catch (e) {
    console.warn(`warning: could not read release checksums (${e}); skipping verification`);
    return undefined;
  }
}

function extract(archive: string, dest: string) {
  const result =
    process.platform === "win32" && archive.endsWith(".zip")
      ? spawnSync(
          "powershell",
          [
            "-NoProfile",
            "-Command",
            `Expand-Archive -LiteralPath '${archive}' -DestinationPath '${dest}' -Force`,
          ],
          { stdio: "inherit" },
        )
      : spawnSync("tar", ["-xf", archive, "-C", dest], { stdio: "inherit" });
  if (result.status !== 0) throw new Error(`failed to extract ${archive}`);
}

async function main() {
  const from = flag("--from");
  if (from) {
    install(from, LOCAL);
    return;
  }

  const key = platformKey(flag("--target") ?? process.env.TAURI_ENV_TARGET_TRIPLE);
  const asset = config.assets[key];
  const version = `${config.tag} (${asset})`;
  const versionFile = join(outDir, "VERSION");
  const current = existsSync(versionFile) ? readFileSync(versionFile, "utf8").trim() : "";
  if (!args.includes("--force") && (current === version || current === LOCAL)) {
    console.log(`llama.cpp ${current} already present (use --force to replace)`);
    return;
  }

  mkdirSync(cacheDir, { recursive: true });
  const archive = join(cacheDir, asset);
  if (!existsSync(archive)) {
    const url = `https://github.com/${config.repo}/releases/download/${config.tag}/${asset}`;
    console.log(`downloading ${url}`);
    const res = await fetch(url);
    if (!res.ok) {
      const hint =
        res.status === 404
          ? " (a llama.cpp tag can exist before its release assets are published; pin an older tag in scripts/llama.json)"
          : "";
      throw new Error(`download failed: HTTP ${res.status} for ${url}${hint}`);
    }
    writeFileSync(`${archive}.tmp`, new Uint8Array(await res.arrayBuffer()));
    rmSync(archive, { force: true });
    copyFileSync(`${archive}.tmp`, archive);
    rmSync(`${archive}.tmp`);
  }

  const digest = await expectedDigest(asset);
  if (digest) {
    const actual = createHash("sha256").update(readFileSync(archive)).digest("hex");
    if (actual !== digest) {
      rmSync(archive);
      throw new Error(`checksum mismatch for ${asset}: expected ${digest}, got ${actual}`);
    }
    console.log(`verified sha256 ${actual}`);
  }

  const tmp = mkdtempSync(join(tmpdir(), "llama-"));
  try {
    extract(archive, tmp);
    const serverDir = findServerDir(tmp);
    if (!serverDir) throw new Error(`llama-server not found in ${basename(archive)}`);
    install(serverDir, version);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((e) => {
  console.error(String(e instanceof Error ? e.message : e));
  process.exit(1);
});
