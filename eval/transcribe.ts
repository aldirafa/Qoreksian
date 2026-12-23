/**
 * Benchmark for reading handwriting: transcribes photos with the app's own prompt and
 * compares with the text actually written.
 *
 *   bun eval/transcribe.ts --data eval/data/tulisan-tangan-sintetis --url http://127.0.0.1:8090 \
 *     [--label name] [--out results.json] [--side 1280]
 *   bun eval/transcribe.ts --report results.json [--data ...]
 *
 * The data folder holds the photos and truth.json: [{ nis, pages: [file names], text }].
 * Needs a llama-server started with the model's --mmproj file (see eval/README.md).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import sharp from "sharp";
import { joinPages, PAGE_MAX_SIDE, transcribePage } from "@/features/tasks/transcribe";
import { connectServer, serverModel } from "./llama";

type Truth = { nis: string; font?: string; pages: string[]; text: string };
type Read = { nis: string; text: string; pageMs: number[]; imageTokens: (number | null)[] };
type Results = { label: string; model: string; side: number; startedAt: string; read: Read[] };

const { values: args } = parseArgs({
  options: {
    data: { type: "string", default: "eval/data/tulisan-tangan-sintetis" },
    url: { type: "string" },
    label: { type: "string", default: "run" },
    out: { type: "string" },
    report: { type: "string" },
    side: { type: "string", default: String(PAGE_MAX_SIDE) },
  },
});

const truth = JSON.parse(readFileSync(join(args.data, "truth.json"), "utf8")) as Truth[];

/** Typos put in the samples on purpose (eval/handwriting/make_samples.py). */
const TYPOS = ["merupkan", "kepercayan", "masarakat", "sehinga", "mejadi"];

const words = (s: string) =>
  s
    .toLocaleLowerCase("id")
    .replace(/[^\p{L}\p{N}\s[\]?]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);

/** Edit distance between two sequences. */
function distance<T>(a: T[], b: T[]) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(
        (prev[j] ?? 0) + 1,
        (cur[j - 1] ?? 0) + 1,
        (prev[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    prev = cur;
  }
  return prev[b.length] ?? 0;
}

/** Word error rate and how many of the student's typos the transcript kept. */
export function compare(expected: string, got: string) {
  const want = words(expected);
  const have = words(got);
  const typos = TYPOS.filter((t) => want.includes(t));
  return {
    wer: want.length ? distance(want, have) / want.length : 0,
    cer: expected.length ? distance([...expected], [...got]) / expected.length : 0,
    typos: typos.length,
    typosKept: typos.filter((t) => have.includes(t)).length,
    unreadable: got.split("[?]").length - 1,
  };
}

async function dataUrl(file: string, side: number) {
  const jpeg = await sharp(file)
    .resize(side, side, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
}

async function run(url: string): Promise<Results> {
  connectServer(url);
  const side = Number(args.side);
  const results: Results = {
    label: args.label,
    model: await serverModel(url),
    side,
    startedAt: new Date().toISOString(),
    read: [],
  };
  for (const [i, t] of truth.entries()) {
    const texts: string[] = [];
    const pageMs: number[] = [];
    const imageTokens: (number | null)[] = [];
    for (const [p, page] of t.pages.entries()) {
      const out = await transcribePage(await dataUrl(join(args.data, page), side), {
        language: "Bahasa Indonesia",
        page: p + 1,
        pages: t.pages.length,
      });
      texts.push(out.text);
      pageMs.push(out.result.wallMs);
      imageTokens.push(out.result.timings.promptTokens);
    }
    results.read.push({ nis: t.nis, text: joinPages(texts), pageMs, imageTokens });
    const c = compare(t.text, joinPages(texts));
    console.error(
      `${i + 1}/${truth.length} ${t.nis} WER ${(c.wer * 100).toFixed(1)}% typo ${c.typosKept}/${c.typos} (${pageMs.map((m) => Math.round(m / 1000)).join("+")} s)`,
    );
    if (args.out) writeFileSync(args.out, `${JSON.stringify(results, null, 2)}\n`);
  }
  return results;
}

function report(r: Results) {
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const rows = r.read.map((x) => {
    const t = truth.find((y) => y.nis === x.nis);
    return { x, t, c: compare(t?.text ?? "", x.text) };
  });
  const sum = (f: (c: ReturnType<typeof compare>) => number) =>
    rows.reduce((n, { c }) => n + f(c), 0);
  const pages = rows.flatMap(({ x }) => x.pageMs);
  const lines = [
    `## ${r.label}: ${r.model}, sisi gambar ${r.side} px (${rows.length} jawaban, ${pages.length} halaman)`,
    "",
    "| Jawaban | Tulisan | Halaman | Salah kata (WER) | Salah huruf (CER) | Salah eja dipertahankan | [?] | Waktu |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map(
      ({ x, t, c }) =>
        `| ${x.nis} | ${t?.font ?? ""} | ${x.pageMs.length} | ${pct(c.wer)} | ${pct(c.cer)} | ${c.typosKept}/${c.typos} | ${c.unreadable} | ${x.pageMs.map((m) => Math.round(m / 1000)).join(" + ")} s |`,
    ),
    "",
    `Rata-rata salah kata: ${pct(sum((c) => c.wer) / rows.length)}. Salah eja siswa yang tetap disalin: ${sum((c) => c.typosKept)}/${sum((c) => c.typos)}. Rata-rata waktu per halaman: ${Math.round(pages.reduce((a, b) => a + b, 0) / Math.max(1, pages.length) / 1000)} s.`,
    "",
  ];
  return lines.join("\n");
}

if (args.report) {
  console.log(report(JSON.parse(readFileSync(args.report, "utf8")) as Results));
} else {
  if (!args.url) throw new Error("--url is required");
  console.log(report(await run(args.url)));
}
