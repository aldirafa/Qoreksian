/** Grading results as text to paste elsewhere and as an Excel workbook. */
import type { TFunction } from "i18next";
import type { ExportSheet } from "@/lib/api";
import type { CriterionGrade } from "./grade";
import { criterionMax, formatRange, levelsAscending, type RubricCriterion } from "./rubric";
import type { FeedbackResult, GradeResult, Result } from "./session";

function gradeOf(r: GradeResult, c: RubricCriterion): CriterionGrade | null {
  const g = r.criteria.find((x) => x.criterionId === c.id);
  return g && !("error" in g) ? g : null;
}

function levelText(c: RubricCriterion, g: CriterionGrade): string {
  if (g.level == null) return "";
  const l = levelsAscending(c)[g.level - 1];
  const label = l?.label.trim();
  return label ? `${g.level} (${label})` : `${g.level}`;
}

export function scoreSum(r: GradeResult) {
  let total = 0;
  let max = 0;
  for (const c of r.rubric.criteria) {
    max += criterionMax(c);
    total += gradeOf(r, c)?.score ?? 0;
  }
  return { total, max };
}

function keywordLines(t: TFunction, r: Result): string[] {
  if (r.keywords.length === 0) return [];
  return [
    `${t("result.keywords")}: ${r.keywords
      .map(
        (k) =>
          `${k.keyword} (${k.spans.length ? t("result.keywordFound") : t("result.keywordMissing")})`,
      )
      .join(", ")}`,
  ];
}

export function resultText(t: TFunction, r: Result): string {
  const lines = [t("result.title")];
  if (r.studentName.trim()) lines.push(`${t("answer.name")}: ${r.studentName.trim()}`);
  if (r.question.trim()) lines.push(`${t("question.label")}: ${r.question.trim()}`);
  lines.push("");
  if (r.kind === "feedbackOnly") return feedbackText(t, r, lines);
  for (const c of r.rubric.criteria) {
    const g = gradeOf(r, c);
    lines.push(`${c.name}`);
    if (!g) {
      lines.push(`  ${t("result.notGraded")}`, "");
      continue;
    }
    const level = levelText(c, g);
    lines.push(
      `  ${level ? `${t("result.level")}: ${level} · ` : ""}${t("result.score")}: ${g.score} / ${criterionMax(c)}`,
      `  ${t("result.reason")}: ${g.reason}`,
    );
    if (g.evidence.length)
      lines.push(`  ${t("result.evidence")}: ${g.evidence.map((e) => `“${e.quote}”`).join("; ")}`);
    lines.push(`  ${t("result.suggestion")}: ${g.suggestion}`, "");
  }
  const { total, max } = scoreSum(r);
  lines.push(`${t("result.scoreSum")}: ${total} / ${max}`);
  if (r.finalScore.trim()) lines.push(`${t("result.finalScore")}: ${r.finalScore.trim()}`);
  if (r.teacherNote.trim()) lines.push(`${t("result.teacherNote")}: ${r.teacherNote.trim()}`);
  lines.push(...keywordLines(t, r));
  return lines.join("\n").trim();
}

function feedbackText(t: TFunction, r: FeedbackResult, lines: string[]): string {
  lines.push(`${t("result.strengths")}:`, ...r.strengths.map((s) => `- ${s}`));
  lines.push(`${t("result.weaknesses")}:`, ...r.weaknesses.map((s) => `- ${s}`));
  if (r.evidence.length)
    lines.push(`${t("result.evidence")}: ${r.evidence.map((e) => `“${e.quote}”`).join("; ")}`);
  lines.push(`${t("result.suggestion")}: ${r.suggestion}`, ...keywordLines(t, r));
  return lines.join("\n").trim();
}

export function resultSheets(t: TFunction, r: Result): ExportSheet[] {
  const info: ExportSheet = {
    name: t("export.infoSheet"),
    columns: [
      { header: t("export.item"), width: 22 },
      { header: t("export.value"), width: 90 },
    ],
    rows: [
      [t("answer.name"), r.studentName.trim() || null],
      [t("question.label"), r.question.trim() || null],
      [t("answer.label"), r.answer.trim()],
      ...r.keywords.map((k) => [
        `${t("result.keyword")}: ${k.keyword}`,
        k.spans.length ? t("result.keywordFound") : t("result.keywordMissing"),
      ]),
    ],
  };
  if (r.kind === "feedbackOnly") {
    return [
      {
        name: t("export.feedbackSheet"),
        columns: [
          { header: t("export.item"), width: 22 },
          { header: t("export.value"), width: 90 },
        ],
        rows: [
          ...r.strengths.map((s) => [t("result.strengths"), s]),
          ...r.weaknesses.map((s) => [t("result.weaknesses"), s]),
          ...r.evidence.map((e) => [t("result.evidence"), e.quote]),
          [t("result.suggestion"), r.suggestion],
        ],
      },
      info,
    ];
  }
  const { total, max } = scoreSum(r);
  info.rows.push(
    [t("result.scoreSum"), `${total} / ${max}`],
    [t("result.finalScore"), r.finalScore.trim() || null],
    [t("result.teacherNote"), r.teacherNote.trim() || null],
  );
  return [
    {
      name: t("export.gradesSheet"),
      columns: [
        { header: t("rubric.criterion"), width: 24 },
        { header: t("result.level"), width: 14 },
        { header: t("result.score"), width: 8 },
        { header: t("result.maxScore"), width: 8 },
        { header: t("result.reason"), width: 50 },
        { header: t("result.suggestion"), width: 50 },
        { header: t("result.evidence"), width: 50 },
      ],
      rows: r.rubric.criteria.map((c) => {
        const g = gradeOf(r, c);
        if (!g) return [c.name, null, null, criterionMax(c), t("result.notGraded"), null, null];
        const levels = levelsAscending(c);
        const range = g.level != null ? levels[g.level - 1] : null;
        return [
          c.name,
          levelText(c, g) || (range ? formatRange(range.minScore, range.maxScore) : null),
          g.score,
          criterionMax(c),
          g.reason,
          g.suggestion,
          g.evidence.map((e) => `“${e.quote}”`).join("\n") || null,
        ];
      }),
    },
    info,
  ];
}
