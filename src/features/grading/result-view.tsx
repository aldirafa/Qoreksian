import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCopy,
  FileSpreadsheet,
  SearchX,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { resultSheets, resultText, scoreSum } from "./export";
import type { CriterionGrade, Evidence, KeywordHit } from "./grade";
import { describeGradingError } from "./job-status";
import {
  clampScore,
  criterionMax,
  formatRange,
  levelsAscending,
  type RubricCriterion,
} from "./rubric";
import { ErrorAlert } from "./rubric-section";
import type { FeedbackResult, GradeResult, Result } from "./session";
import { type Mark, segments } from "./text-match";

/** Copy the result as text, or save it as an Excel file. */
export function CopyExportButtons({ result }: { result: Result }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const [exported, setExported] = useState<string | null>(null);

  async function copy() {
    await navigator.clipboard.writeText(resultText(t, result));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function exportExcel() {
    setError(null);
    const base = result.studentName.trim() || t("export.defaultName");
    const path = await saveDialog({
      defaultPath: `${safeFileName(base)}.xlsx`,
      filters: [{ name: "Excel", extensions: ["xlsx"] }],
    });
    if (!path) return;
    try {
      await api.exportXlsx(path, resultSheets(t, result));
      setExported(path);
    } catch (e) {
      setError(describeGradingError(t, e));
    }
  }

  return (
    <>
      <Button onClick={() => void copy()}>
        {copied ? <Check /> : <ClipboardCopy />}
        {copied ? t("common.copied") : t("result.copy")}
      </Button>
      <Button variant="outline" onClick={() => void exportExcel()}>
        <FileSpreadsheet />
        {t("result.export")}
      </Button>
      {(exported || error) && (
        <div className="basis-full">
          {exported && (
            <p className="text-muted-foreground text-sm">
              {t("result.exported", { path: exported })}
            </p>
          )}
          <ErrorAlert error={error} />
        </div>
      )}
    </>
  );
}

export function safeFileName(name: string) {
  return name.replace(/[\\/:*?"<>|]/g, "").trim() || "hasil";
}

/**
 * A grading result the teacher can check and edit. `actions` stay at the bottom of the
 * window while the teacher reads a long result.
 */
export function ResultView({
  result,
  running,
  onChange,
  actions,
  finalScoreNote,
}: {
  result: Result;
  running: boolean;
  onChange: (r: Result) => void;
  actions?: React.ReactNode;
  finalScoreNote?: string;
}) {
  return (
    <div className="flex flex-col gap-6">
      <AnswerWithMarks result={result} />
      {result.keywords.length > 0 && <KeywordResults hits={result.keywords} />}
      {result.kind === "rubric" ? (
        <RubricResult
          result={result}
          running={running}
          onChange={onChange}
          finalScoreNote={finalScoreNote}
        />
      ) : (
        <FeedbackOnlyResult result={result} onChange={onChange} />
      )}
      {!running && actions && (
        <div className="sticky bottom-0 z-10 -mx-6 flex flex-wrap gap-2 border-t bg-card px-6 py-3">
          {actions}
        </div>
      )}
    </div>
  );
}

function AnswerWithMarks({ result }: { result: Result }) {
  const { t } = useTranslation();
  const evidence: Evidence[] =
    result.kind === "rubric"
      ? result.criteria.flatMap((g) => ("error" in g ? [] : g.evidence))
      : result.evidence;
  const marks: Mark[] = [
    ...evidence.flatMap((e) => (e.spans ?? []).map((s) => ({ ...s, kind: "evidence" as const }))),
    ...result.keywords.flatMap((k) => k.spans.map((s) => ({ ...s, kind: "keyword" as const }))),
  ];
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <p className="font-medium">
          {t("result.answerOf", { name: result.studentName.trim() || t("result.student") })}
        </p>
        <p className="flex gap-3 text-muted-foreground text-xs">
          <span>
            <mark className="rounded bg-yellow-200 px-1 dark:bg-yellow-700/60">
              {t("result.legendEvidence")}
            </mark>
          </span>
          {result.keywords.length > 0 && (
            <span className="underline decoration-2 decoration-sky-600 underline-offset-2">
              {t("result.legendKeyword")}
            </span>
          )}
        </p>
      </div>
      <p className="max-h-80 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-sm leading-relaxed">
        {segments(result.answer, marks).map((s, i) =>
          s.kind === "evidence" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: pieces never reorder
            <mark key={i} className="rounded bg-yellow-200 dark:bg-yellow-700/60 dark:text-inherit">
              {s.text}
            </mark>
          ) : s.kind === "keyword" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: pieces never reorder
            <span key={i} className="underline decoration-2 decoration-sky-600 underline-offset-2">
              {s.text}
            </span>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: pieces never reorder
            <span key={i}>{s.text}</span>
          ),
        )}
      </p>
    </div>
  );
}

function KeywordResults({ hits }: { hits: KeywordHit[] }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="font-medium">{t("result.keywords")}</p>
      <ul className="flex flex-wrap gap-2">
        {hits.map((h) => (
          <li
            key={h.keyword}
            className={cn(
              "flex items-center gap-1 rounded-full border px-3 py-0.5",
              h.spans.length
                ? "border-green-600/40 text-green-800 dark:text-green-300"
                : "border-amber-600/40 text-amber-800 dark:text-amber-300",
            )}
          >
            {h.spans.length ? (
              <CheckCircle2 className="size-3.5" />
            ) : (
              <SearchX className="size-3.5" />
            )}
            {h.keyword}
            <span className="text-muted-foreground text-xs">
              {h.spans.length
                ? t("result.keywordCount", { count: h.spans.length })
                : t("result.keywordMissing")}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-muted-foreground text-xs">{t("result.keywordNote")}</p>
    </div>
  );
}

function RubricResult({
  result,
  running,
  onChange,
  finalScoreNote,
}: {
  result: GradeResult;
  running: boolean;
  onChange: (r: Result) => void;
  finalScoreNote?: string;
}) {
  const { t } = useTranslation();
  const { total, max } = scoreSum(result);
  return (
    <div className="flex flex-col gap-4">
      {result.rubric.criteria.map((c) => {
        const g = result.criteria.find((x) => x.criterionId === c.id);
        if (!g)
          return (
            <div
              key={c.id}
              className="rounded-lg border border-dashed p-4 text-muted-foreground text-sm"
            >
              {c.name}: {running ? t("result.waiting") : t("result.notGraded")}
            </div>
          );
        if ("error" in g)
          return (
            <div key={c.id} className="rounded-lg border border-destructive/50 p-4 text-sm">
              <p className="font-medium">{c.name}</p>
              <p className="text-destructive">{t("result.criterionFailed")}</p>
              <p className="font-mono text-xs opacity-70">{g.error}</p>
            </div>
          );
        return (
          <CriterionCard
            key={c.id}
            criterion={c}
            grade={g}
            onChange={(patch) =>
              onChange({
                ...result,
                criteria: result.criteria.map((x) =>
                  x.criterionId === c.id && !("error" in x) ? { ...x, ...patch } : x,
                ),
              })
            }
          />
        );
      })}

      {!running && (
        <div className="flex flex-col gap-3 rounded-lg border bg-muted/40 p-4 text-sm">
          <p>
            <span className="font-medium">{t("result.scoreSum")}:</span> {total} / {max}{" "}
            <span className="text-muted-foreground">({t("result.scoreSumNote")})</span>
          </p>
          {!result.complete && (
            <p className="text-amber-700 dark:text-amber-400">{t("result.incomplete")}</p>
          )}
          <label className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{t("result.finalScore")}</span>
            <Input
              className="w-28"
              value={result.finalScore}
              placeholder={t("result.finalScorePlaceholder")}
              onChange={(e) => onChange({ ...result, finalScore: e.target.value })}
            />
            <span className="text-muted-foreground text-xs">
              {finalScoreNote ?? t("result.finalScoreNote")}
            </span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium">{t("result.teacherNote")}</span>
            <Textarea
              value={result.teacherNote}
              onChange={(e) => onChange({ ...result, teacherNote: e.target.value })}
              className="bg-background"
            />
          </label>
        </div>
      )}
    </div>
  );
}

function CriterionCard({
  criterion: c,
  grade: g,
  onChange: set,
}: {
  criterion: RubricCriterion;
  grade: CriterionGrade;
  onChange: (patch: Partial<CriterionGrade>) => void;
}) {
  const { t } = useTranslation();
  const levels = levelsAscending(c);
  const edited = g.level !== g.ai.level || g.score !== g.ai.score;
  const levelName = (n: number | null) => {
    if (n == null) return "";
    const l = levels[n - 1];
    return l ? `${n}${l.label.trim() ? ` · ${l.label.trim()}` : ""}` : `${n}`;
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="font-medium text-base">{c.name}</p>
        {levels.length > 0 && (
          <label className="flex items-center gap-2">
            <span className="text-muted-foreground">{t("result.level")}</span>
            <select
              className="h-9 rounded-md border bg-transparent px-2 dark:bg-input/30"
              value={g.level ?? ""}
              onChange={(e) => {
                const level = Number(e.target.value);
                const l = levels[level - 1] ?? null;
                set({ level, score: clampScore(c, l, g.score) });
              }}
            >
              {levels.map((l, i) => (
                <option key={l.id} value={i + 1}>
                  {levelName(i + 1)} ({t("result.scoreShort")} {formatRange(l.minScore, l.maxScore)}
                  )
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex items-center gap-2">
          <span className="text-muted-foreground">{t("result.score")}</span>
          <Input
            type="number"
            inputMode="decimal"
            className="w-20"
            value={g.score}
            onChange={(e) => set({ score: Number(e.target.value) })}
          />
          <span className="text-muted-foreground">/ {criterionMax(c)}</span>
        </label>
        {edited && (
          <span className="text-muted-foreground text-xs">
            {t("result.aiSaid", {
              level: g.ai.level != null ? `${t("result.level")} ${levelName(g.ai.level)}, ` : "",
              score: g.ai.score,
            })}
          </span>
        )}
      </div>

      {g.secondOpinion && (
        <p className="flex items-start gap-2 text-amber-700 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t("result.inconsistent", {
            other:
              g.secondOpinion.level != null
                ? `${t("result.level")} ${levelName(g.secondOpinion.level)}`
                : `${t("result.score")} ${g.secondOpinion.score}`,
          })}
        </p>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-muted-foreground">{t("result.reasonForTeacher")}</span>
        <Textarea value={g.reason} onChange={(e) => set({ reason: e.target.value })} />
      </label>

      {g.evidence.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground">{t("result.evidence")}</span>
          <ul className="flex flex-col gap-1">
            {g.evidence.map((e) => (
              <EvidenceItem key={e.quote} evidence={e} />
            ))}
          </ul>
        </div>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-muted-foreground">{t("result.suggestionForStudent")}</span>
        <Textarea value={g.suggestion} onChange={(e) => set({ suggestion: e.target.value })} />
      </label>
    </div>
  );
}

function EvidenceItem({ evidence: e }: { evidence: Evidence }) {
  const { t } = useTranslation();
  return (
    <li className="flex items-start gap-2">
      {e.spans ? (
        <CheckCircle2
          className="mt-0.5 size-4 shrink-0 text-green-700 dark:text-green-400"
          aria-label={t("result.quoteFound")}
        />
      ) : (
        <AlertTriangle
          className="mt-0.5 size-4 shrink-0 text-amber-600"
          aria-label={t("result.quoteMissing")}
        />
      )}
      <span>
        “{e.quote}”
        {!e.spans && (
          <span className="ml-1 text-amber-700 text-xs dark:text-amber-400">
            {t("result.quoteMissing")}
          </span>
        )}
      </span>
    </li>
  );
}

function FeedbackOnlyResult({
  result,
  onChange,
}: {
  result: FeedbackResult;
  onChange: (r: Result) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4 text-sm">
      <p className="text-muted-foreground">{t("result.noScore")}</p>
      <List title={t("result.strengths")} items={result.strengths} />
      <List title={t("result.weaknesses")} items={result.weaknesses} />
      {result.evidence.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="font-medium">{t("result.evidence")}</span>
          <ul className="flex flex-col gap-1">
            {result.evidence.map((e) => (
              <EvidenceItem key={e.quote} evidence={e} />
            ))}
          </ul>
        </div>
      )}
      <label className="flex flex-col gap-1">
        <span className="font-medium">{t("result.suggestionForStudent")}</span>
        <Textarea
          value={result.suggestion}
          onChange={(e) => onChange({ ...result, suggestion: e.target.value })}
        />
      </label>
    </div>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="font-medium">{title}</span>
      <ul className="list-disc pl-5">
        {items.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </div>
  );
}
