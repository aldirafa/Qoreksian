/**
 * Benchmark: grades a dataset with the app's own prompts and compares with the teacher.
 *
 *   bun eval/grade.ts --data eval/data/simpati-antipati --url http://127.0.0.1:8080 \
 *     [--all] [--style ringkas|lengkap] [--label name] [--out results.json] [--resume]
 *   bun eval/grade.ts --report results.json [--data ...]
 *
 * Needs a llama-server started like the app starts it (see eval/README.md). By default
 * only the answers the teacher scored are graded; --all grades every answer.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import type { FeedbackStyle } from "@/features/grading/feedback-style";
import { gradeAnswer } from "@/features/grading/grade";
import type { GradingContext } from "@/features/grading/prompts";
import { levelsAscending, type Rubric } from "@/features/grading/rubric";
import { calibrationExamples, newStudent, newTask } from "@/features/tasks/task";
import { api, type ChatRequest, type ChatResult } from "@/lib/api";

type Scores = Record<string, number>;
type Answer = {
  nis: string;
  name: string;
  answer: string;
  teacher: Scores | null;
  teacherNote: string | null;
  /** Scores the app gave before, for reference (e.g. a teacher's test run). */
  previousAi: Scores | null;
};
type TaskFile = {
  name: string;
  question: string;
  essayLanguage: string;
  feedbackLanguage: string;
  style: FeedbackStyle;
  address: "kamu" | "anda" | "nama";
  rubric: Rubric;
};
type Graded = {
  nis: string;
  scores: Scores;
  levels: Record<string, number | null>;
  reasons: Record<string, string>;
  errors: string[];
  ms: number;
};
type Results = { label: string; model: string; style: string; startedAt: string; graded: Graded[] };

const { values: args } = parseArgs({
  options: {
    data: { type: "string", default: "eval/data/simpati-antipati" },
    url: { type: "string" },
    all: { type: "boolean", default: false },
    style: { type: "string" },
    label: { type: "string", default: "run" },
    out: { type: "string" },
    report: { type: "string" },
    resume: { type: "boolean", default: false },
    notes: { type: "boolean", default: false },
    examples: { type: "boolean", default: false },
  },
});

const task = JSON.parse(readFileSync(join(args.data, "task.json"), "utf8")) as TaskFile;
const answers = JSON.parse(readFileSync(join(args.data, "answers.json"), "utf8")) as Answer[];
const criteria = task.rubric.criteria;

// --notes: the teacher's grading notes per criterion (notes.json: criterion id → text).
if (args.notes) {
  const notes = JSON.parse(readFileSync(join(args.data, "notes.json"), "utf8")) as Record<
    string,
    string
  >;
  for (const c of criteria) c.notes = notes[c.id] ?? "";
}

/**
 * --examples: the other answers the teacher scored, as the app would show them after the
 * teacher checked them (leave one out: a student never sees its own answer).
 */
const teacherTask = newTask({
  rubric: task.rubric,
  calibrate: true,
  students: answers.flatMap((a) => {
    if (!a.teacher) return [];
    const grades = criteria.flatMap((c) => {
      const score = a.teacher?.[c.id];
      if (score == null) return [];
      const i = levelsAscending(c).findIndex((l) => score >= l.minScore && score <= l.maxScore);
      const level = i >= 0 ? i + 1 : null;
      return [
        {
          criterionId: c.id,
          level,
          score,
          reason: "",
          suggestion: "",
          evidence: [],
          ai: { level, score },
        },
      ];
    });
    return [
      newStudent({
        id: a.nis,
        answer: a.answer,
        checked: true,
        result: { criteria: grades, keywords: [] },
      }),
    ];
  }),
});

/** Same request the app's Rust side sends (src-tauri/src/llm.rs), without streaming. */
function connectServer(url: string) {
  api.chat = async (req: ChatRequest): Promise<ChatResult> => {
    const started = Date.now();
    const body: Record<string, unknown> = {
      messages: req.messages,
      stream: false,
      temperature: req.temperature ?? 0,
      seed: req.seed ?? 42,
      max_tokens: req.maxTokens ?? 1024,
      cache_prompt: req.cachePrompt ?? true,
    };
    if (req.jsonSchema)
      body.response_format = {
        type: "json_schema",
        json_schema: { name: "result", strict: true, schema: req.jsonSchema },
      };
    const res = await fetch(`${url}/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      // Bun gives up after 5 minutes by default; a big model on CPU can take longer.
      timeout: false,
    } as RequestInit);
    if (!res.ok) throw new Error(`llama-server ${res.status}: ${await res.text()}`);
    const v = (await res.json()) as {
      choices: { message: { content: string }; finish_reason: string | null }[];
    };
    const choice = v.choices[0];
    return {
      content: choice?.message.content ?? "",
      finishReason: choice?.finish_reason ?? null,
      timings: {
        promptTokens: null,
        promptMs: null,
        promptPerSecond: null,
        predictedTokens: null,
        predictedMs: null,
        predictedPerSecond: null,
      },
      wallMs: Date.now() - started,
    };
  };
}

function friendlyName(name: string) {
  const n = name.trim().replace(/\s+/g, " ");
  if (n !== n.toLocaleUpperCase("id")) return n;
  return n.toLocaleLowerCase("id").replace(/(^|[\s'-])(\p{L})/gu, (m) => m.toLocaleUpperCase("id"));
}

async function grade(url: string): Promise<Results> {
  connectServer(url);
  const models = (await (await fetch(`${url}/v1/models`)).json()) as { data?: { id: string }[] };
  const style = (args.style as FeedbackStyle | undefined) ?? task.style;
  const results: Results = {
    label: args.label,
    model: models.data?.[0]?.id ?? "?",
    style,
    startedAt: new Date().toISOString(),
    graded: [],
  };
  // --resume: keep what an interrupted run with the same --out already graded.
  if (args.resume && args.out) {
    try {
      const before = JSON.parse(readFileSync(args.out, "utf8")) as Results;
      results.graded = before.graded;
      results.startedAt = before.startedAt;
    } catch {}
  }
  const done = new Set(results.graded.map((g) => g.nis));
  const todo = answers.filter(
    (a) => a.answer.trim() && (args.all || a.teacher) && !done.has(a.nis),
  );
  for (const [i, a] of todo.entries()) {
    const ctx: GradingContext = {
      question: task.question,
      essayLanguage: task.essayLanguage,
      feedbackLanguage: task.feedbackLanguage,
      style,
      address:
        task.address === "nama" ? friendlyName(a.name) : task.address === "anda" ? "Anda" : "kamu",
    };
    const started = Date.now();
    const out = await gradeAnswer({
      ctx,
      rubric: task.rubric,
      answer: a.answer,
      keywords: [],
      consistency: false,
      examples: args.examples ? (id) => calibrationExamples(teacherTask, id, a.nis) : undefined,
      onProgress: () => {},
      isCancelled: () => false,
    });
    const g: Graded = { nis: a.nis, scores: {}, levels: {}, reasons: {}, errors: [], ms: 0 };
    for (const c of out.criteria) {
      if ("error" in c) g.errors.push(`${c.criterionId}: ${c.error}`);
      else {
        g.scores[c.criterionId] = c.score;
        g.levels[c.criterionId] = c.level;
        g.reasons[c.criterionId] = c.reason;
      }
    }
    g.ms = Date.now() - started;
    results.graded.push(g);
    console.error(
      `${i + 1}/${todo.length} ${a.nis} ${criteria.map((c) => g.scores[c.id] ?? "-").join(" ")} (${Math.round(g.ms / 1000)} s)`,
    );
    if (args.out) writeFileSync(args.out, `${JSON.stringify(results, null, 2)}\n`);
  }
  return results;
}

/** How close a set of scores is to the teacher's, per criterion and in total. */
function compare(name: string, scoresOf: (a: Answer) => Scores | null | undefined) {
  const rows = answers.flatMap((a) => {
    const s = scoresOf(a);
    return a.teacher && s ? [{ a, t: a.teacher, s }] : [];
  });
  const lines = [`\n## ${name} (${rows.length} siswa)\n`];
  lines.push("| Kriteria | Sama | Selisih ≤1 | Rata-rata selisih | AI − guru |");
  lines.push("| --- | --- | --- | --- | --- |");
  let exact = 0;
  let total = 0;
  for (const c of criteria) {
    const pairs = rows.flatMap(({ t, s }) =>
      t[c.id] != null && s[c.id] != null ? [[t[c.id] as number, s[c.id] as number]] : [],
    );
    const n = pairs.length || 1;
    const same = pairs.filter(([t, s]) => t === s).length;
    exact += same;
    total += pairs.length;
    const near = pairs.filter(([t, s]) => Math.abs((t ?? 0) - (s ?? 0)) <= 1).length;
    const mae = pairs.reduce((x, [t, s]) => x + Math.abs((t ?? 0) - (s ?? 0)), 0) / n;
    const bias = pairs.reduce((x, [t, s]) => x + ((s ?? 0) - (t ?? 0)), 0) / n;
    lines.push(
      `| ${c.name} | ${same}/${pairs.length} | ${near}/${pairs.length} | ${mae.toFixed(2)} | ${bias >= 0 ? "+" : ""}${bias.toFixed(2)} |`,
    );
  }
  const sum = (x: Scores) => criteria.reduce((n, c) => n + (x[c.id] ?? 0), 0);
  const totalGap =
    rows.reduce((x, { t, s }) => x + Math.abs(sum(t) - sum(s)), 0) / (rows.length || 1);
  lines.push(
    "",
    `Sama persis: ${exact}/${total} skor. Rata-rata selisih jumlah skor per siswa: ${totalGap.toFixed(2)}.`,
  );
  const off = rows.flatMap(({ a, t, s }) =>
    criteria.flatMap((c) =>
      t[c.id] != null && s[c.id] != null && Math.abs((t[c.id] ?? 0) - (s[c.id] ?? 0)) >= 2
        ? [`- ${a.nis} ${a.name}, ${c.name}: guru ${t[c.id]}, AI ${s[c.id]}`]
        : [],
    ),
  );
  if (off.length) lines.push("", "Selisih 2 atau lebih:", ...off);
  return lines.join("\n");
}

const results = args.report
  ? (JSON.parse(readFileSync(args.report, "utf8")) as Results)
  : args.url
    ? await grade(args.url)
    : null;
if (!args.report && !args.url) {
  console.error("Give --url of a running llama-server, or --report with saved results.");
  process.exit(1);
}

let report = `# ${task.name}\n`;
if (answers.some((a) => a.previousAi))
  report += compare("Penilaian sebelumnya (previousAi)", (a) => a.previousAi);
if (results) {
  const byNis = new Map(results.graded.map((g) => [g.nis, g.scores]));
  report += compare(`${results.label}: ${results.model}, gaya ${results.style}`, (a) =>
    byNis.get(a.nis),
  );
}
console.log(report);
