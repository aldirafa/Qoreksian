/**
 * A rubric as a file to take to another laptop: an Excel file the teacher can read and
 * edit, which Qoreksian loads back exactly, without the AI. Also a plain text copy to
 * paste into a chat or a document.
 */
import type { TFunction } from "i18next";
import type { ExportSheet, SheetRows } from "@/lib/api";
import {
  criterionMax,
  formatRange,
  levelsAscending,
  newId,
  type Rubric,
  type RubricCriterion,
} from "./rubric";

/** In the Info sheet: marks the file as a Qoreksian rubric, in any display language. */
export const RUBRIC_FILE_MARK = "qoreksian-rubrik-1";

/**
 * Sheet 1: one row per level (criterion name repeated); a criterion without levels has
 * one row with only its highest score. Sheet 2: name, question and the mark.
 * Cells are read back by position, so the headers may be in any language.
 */
export function rubricSheets(t: TFunction, r: Rubric): ExportSheet[] {
  const rows: (string | number | null)[][] = [];
  for (const c of r.criteria) {
    const levels = levelsAscending(c);
    // The teacher's grading notes go on the criterion's first row only.
    const notes = () => (rows.at(-1)?.[0] === c.name ? null : c.notes?.trim() || null);
    if (levels.length === 0)
      rows.push([c.name, c.description || null, null, null, 0, c.maxScore, notes()]);
    for (const l of levels)
      rows.push([
        c.name,
        c.description || null,
        l.label || null,
        l.description || null,
        l.minScore,
        l.maxScore,
        notes(),
      ]);
  }
  return [
    {
      name: t("rubricFile.rubricSheet"),
      columns: [
        { header: t("rubricFile.criterion"), width: 24 },
        { header: t("rubricFile.criterionDesc"), width: 30 },
        { header: t("rubricFile.level"), width: 18 },
        { header: t("rubricFile.levelDesc"), width: 60 },
        { header: t("rubricFile.minScore"), width: 10 },
        { header: t("rubricFile.maxScore"), width: 10 },
        { header: t("rubricFile.notes"), width: 40 },
      ],
      rows,
    },
    {
      name: t("rubricFile.infoSheet"),
      columns: [
        { header: t("rubricFile.item"), width: 18 },
        { header: t("rubricFile.value"), width: 80 },
      ],
      rows: [
        [t("rubricFile.name"), r.name || null],
        [t("rubricFile.question"), r.question || null],
        [t("rubricFile.format"), RUBRIC_FILE_MARK],
      ],
    },
  ];
}

const score = (cell: string | undefined) => {
  const n = Number((cell ?? "").replace(",", ".").trim());
  return Number.isFinite(n) ? n : Number.NaN;
};

/**
 * The rubric in a file written by `rubricSheets`, or null when the file is not one
 * (then it is read with the AI like any other document).
 */
export function rubricFromSheets(sheets: SheetRows[], fallbackName: string): Rubric | null {
  const info = sheets.find((s) => s.rows.some((row) => row[1] === RUBRIC_FILE_MARK));
  const table = sheets.find((s) => s !== info);
  if (!info || !table) return null;
  // Rows 2 and 3 of the info sheet hold the name and the question, after its header.
  const name = info.rows[1]?.[1]?.trim() || fallbackName;
  const question = info.rows[2]?.[1] === RUBRIC_FILE_MARK ? "" : (info.rows[2]?.[1] ?? "").trim();

  const criteria: RubricCriterion[] = [];
  for (const row of table.rows.slice(1)) {
    const [cname = "", cdesc = "", label = "", ldesc = "", min, max, notes = ""] = row.map((x) =>
      x.trim(),
    );
    let c = criteria.at(-1);
    // A blank criterion cell continues the one above, as when cells are merged.
    if (!c || (cname && cname !== c.name)) {
      c = { id: newId(), name: cname, description: cdesc, maxScore: 0, levels: [] };
      criteria.push(c);
    }
    if (!c.description && cdesc) c.description = cdesc;
    if (!c.notes && notes) c.notes = notes;
    const hi = score(max);
    const lo = min ? score(min) : hi;
    if (!label && !ldesc) {
      // A criterion without levels: only its highest score.
      if (Number.isFinite(hi)) c.maxScore = hi;
      continue;
    }
    c.levels.push({
      id: newId(),
      label,
      description: ldesc,
      minScore: Math.min(lo, hi),
      maxScore: Math.max(lo, hi),
    });
  }
  if (criteria.length === 0) return null;
  for (const c of criteria) if (c.levels.length) c.maxScore = criterionMax(c);
  return { id: newId(), name, question, criteria };
}

/** The rubric as readable text, for a chat message or a document. */
export function rubricText(t: TFunction, r: Rubric): string {
  const lines = [`# ${r.name || t("rubric.untitled")}`];
  if (r.question) lines.push("", `${t("rubricFile.question")}: ${r.question}`);
  r.criteria.forEach((c, i) => {
    lines.push("", `## ${i + 1}. ${c.name} (${t("rubricFile.max", { max: criterionMax(c) })})`);
    if (c.description) lines.push(c.description);
    const levels = levelsAscending(c);
    if (levels.length === 0)
      lines.push(`- ${t("rubricFile.scoreRange", { range: formatRange(0, c.maxScore) })}`);
    for (const l of [...levels].reverse()) {
      const head = l.label ? `**${l.label}**` : "";
      const range = t("rubricFile.scoreRange", { range: formatRange(l.minScore, l.maxScore) });
      lines.push(`- ${[head, `(${range})`].filter(Boolean).join(" ")}: ${l.description}`);
    }
    if (c.notes?.trim()) lines.push("", `${t("calibration.notes")}: ${c.notes.trim()}`);
  });
  return lines.join("\n");
}
