/** A class task's results as an Excel workbook, and every student's suggestions as text. */
import i18next, { type TFunction } from "i18next";
import { criterionMax, formatRange, levelsAscending } from "@/features/grading/rubric";
import type { ExportSheet } from "@/lib/api";
import {
  type FinalScoreFormula,
  gradeFor,
  parseScore,
  scoreTotal,
  studentStatus,
  type Task,
} from "./task";

/** A number cell when the teacher typed a number, so Excel can calculate with it. */
function scoreCell(text: string): string | number | null {
  const n = parseScore(text);
  return n ?? (text.trim() || null);
}

export function formulaText(t: TFunction, f: FinalScoreFormula) {
  return t("finalScore.formulaText", {
    scale: f.scale,
    rounding: t(`finalScore.rounding.${f.rounding}`),
    decimals: t("finalScore.decimals", { count: f.decimals }),
  });
}

export function taskSheets(t: TFunction, task: Task, models: Map<string, string>): ExportSheet[] {
  const criteria = task.rubric?.criteria ?? [];
  const showNumber = task.students.some((s) => s.number.trim());
  const max = criteria.reduce((sum, c) => sum + criterionMax(c), 0);

  const recap: ExportSheet = {
    name: t("taskExport.recapSheet"),
    columns: [
      { header: t("taskExport.no"), width: 5 },
      { header: t("students.name"), width: 28 },
      { header: t("students.nis"), width: 14 },
      ...(showNumber ? [{ header: t("students.number"), width: 8 }] : []),
      ...criteria.map((c) => ({ header: `${c.name} (${criterionMax(c)})`, width: 12 })),
      { header: t("taskExport.total", { max }), width: 12 },
      { header: t("result.finalScore"), width: 11 },
      { header: t("students.status"), width: 16 },
      { header: t("result.teacherNote"), width: 40 },
    ],
    rows: task.students.map((s, i) => [
      i + 1,
      s.name,
      s.nis || null,
      ...(showNumber ? [s.number || null] : []),
      ...criteria.map((c) => gradeFor(s, c.id)?.score ?? null),
      s.result ? scoreTotal(task, s).total : null,
      scoreCell(s.finalScore),
      t(`students.statuses.${studentStatus(task, s)}`),
      s.teacherNote.trim() || null,
    ]),
  };

  const detail: ExportSheet = {
    name: t("taskExport.detailSheet"),
    columns: [
      { header: t("students.name"), width: 24 },
      { header: t("students.nis"), width: 14 },
      { header: t("rubric.criterion"), width: 22 },
      { header: t("result.level"), width: 14 },
      { header: t("result.score"), width: 8 },
      { header: t("result.maxScore"), width: 8 },
      { header: t("result.reason"), width: 50 },
      { header: t("result.suggestion"), width: 50 },
      { header: t("result.evidence"), width: 50 },
    ],
    rows: task.students.flatMap((s) =>
      criteria.map((c) => {
        const g = gradeFor(s, c.id);
        const base = [s.name, s.nis || null, c.name];
        if (!g) {
          const st = studentStatus(task, s);
          const why =
            st === "empty" || st === "tooLong"
              ? t(`students.statuses.${st}`)
              : t("result.notGraded");
          return [...base, null, null, criterionMax(c), why, null, null];
        }
        const level = g.level != null ? levelsAscending(c)[g.level - 1] : undefined;
        const label = level?.label.trim();
        return [
          ...base,
          g.level != null ? (label ? `${g.level} (${label})` : `${g.level}`) : null,
          g.score,
          criterionMax(c),
          g.reason,
          g.suggestion,
          g.evidence.map((e) => `“${e.quote}”`).join("\n") || null,
        ];
      }),
    ),
  };

  const used = new Set(task.students.map((s) => s.result?.run?.modelId).filter(Boolean));
  const rubricLines = criteria.map((c) => {
    const levels = levelsAscending(c)
      .map(
        (l, i) =>
          `${i + 1}${l.label.trim() ? ` ${l.label.trim()}` : ""} (${formatRange(l.minScore, l.maxScore)}): ${l.description.trim()}`,
      )
      .join("\n");
    return [c.name, levels || `0–${c.maxScore}`];
  });
  const info: ExportSheet = {
    name: t("export.infoSheet"),
    columns: [
      { header: t("export.item"), width: 24 },
      { header: t("export.value"), width: 90 },
    ],
    rows: [
      [t("tasks.name"), task.name.trim() || null],
      [t("question.label"), task.question.trim() || null],
      [t("taskExport.students"), task.students.length],
      [
        t("taskExport.models"),
        [...used].map((id) => models.get(id as string) ?? id).join(", ") || null,
      ],
      [t("feedback.title"), t(`feedback.${task.style}.name`)],
      [t("options.consistency"), task.consistency ? t("taskExport.on") : t("taskExport.off")],
      [
        t("finalScore.title"),
        task.formula ? formulaText(t, task.formula) : t("taskExport.noFormula"),
      ],
      [t("taskExport.exportedAt"), new Date().toLocaleString(i18next.language)],
      ...rubricLines.map(([name, levels]) => [`${t("rubric.criterion")}: ${name}`, levels ?? null]),
    ],
  };
  return [recap, detail, info];
}

/** Every student's suggestions, one block per student, to share with the class. */
export function suggestionsText(t: TFunction, task: Task): string {
  const criteria = task.rubric?.criteria ?? [];
  return task.students
    .filter((s) => s.result)
    .map((s) => {
      const lines = criteria
        .map((c) => ({ c, g: gradeFor(s, c.id) }))
        .filter(({ g }) => g?.suggestion.trim())
        .map(({ c, g }) => `- ${c.name}: ${g?.suggestion.trim()}`);
      return [s.name || t("result.student"), ...lines].join("\n");
    })
    .join("\n\n");
}
