/**
 * Feedback for students as PDF: one file per student, or one file with a page per
 * student for printing. Only what is meant for the student: scores, the level reached,
 * suggestions, the teacher's note and the answer with the evidence marked. The AI's
 * reasons are for the teacher and are left out.
 */
import type { TFunction } from "i18next";
import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";
import { criterionMax, levelsAscending } from "@/features/grading/rubric";
import type { Span } from "@/features/grading/text-match";
import { gradeFor, type Student, scoreTotal, type Task } from "./task";

const MARK = "#fde68a";
const MUTED = "#6b7280";

/** Evidence of every criterion, merged into non-overlapping ranges. */
export function markedRanges(s: Student): Span[] {
  const spans = (s.result?.criteria ?? []).flatMap((g) =>
    "error" in g ? [] : g.evidence.flatMap((e) => e.spans ?? []),
  );
  spans.sort((a, b) => a.start - b.start);
  const merged: Span[] = [];
  for (const sp of spans) {
    const last = merged.at(-1);
    if (last && sp.start <= last.end) last.end = Math.max(last.end, sp.end);
    else merged.push({ ...sp });
  }
  return merged;
}

/** The answer as text runs, the evidence with a highlight. */
export function markedAnswer(answer: string, ranges: Span[]) {
  const runs: { text: string; background?: string }[] = [];
  let at = 0;
  for (const r of ranges) {
    if (r.start > at) runs.push({ text: answer.slice(at, r.start) });
    runs.push({ text: answer.slice(r.start, r.end), background: MARK });
    at = r.end;
  }
  if (at < answer.length) runs.push({ text: answer.slice(at) });
  return runs;
}

/** One student's pages. */
export function studentContent(t: TFunction, task: Task, s: Student, date: string): Content[] {
  const criteria = task.rubric?.criteria ?? [];
  const { total, max } = scoreTotal(task, s);
  const who = [
    s.nis && `${t("students.nis")} ${s.nis}`,
    s.number && `${t("students.number")} ${s.number}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const head: Content[] = [
    { text: task.name || t("tasks.untitled"), style: "title" },
    { text: s.name || t("result.student"), style: "name" },
    { text: [who, date].filter(Boolean).join(" · "), style: "muted", margin: [0, 0, 0, 8] },
  ];
  if (task.question.trim())
    head.push({
      text: [{ text: `${t("pdf.question")}: `, bold: true }, task.question.trim()],
      margin: [0, 0, 0, 8],
    });

  const scores: Content = {
    table: {
      widths: ["*", "auto", "auto"],
      headerRows: 1,
      body: [
        [
          { text: t("rubric.criterion"), bold: true },
          { text: t("result.level"), bold: true },
          { text: t("result.score"), bold: true, alignment: "right" },
        ],
        ...criteria.map((c) => {
          const g = gradeFor(s, c.id);
          const levels = levelsAscending(c);
          const level = g?.level != null ? levels[g.level - 1] : undefined;
          const label = level?.label.trim();
          const levelText =
            g?.level != null
              ? [
                  label && label !== c.name ? label : "",
                  t("pdf.levelOf", { n: g.level, total: levels.length }),
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "–";
          return [
            c.name,
            levelText,
            { text: g ? `${g.score} / ${criterionMax(c)}` : "–", alignment: "right" as const },
          ];
        }),
        [
          { text: t("pdf.total"), bold: true },
          "",
          { text: `${total} / ${max}`, bold: true, alignment: "right" },
        ],
      ],
    },
    layout: "lightHorizontalLines",
    margin: [0, 0, 0, 6],
  };

  const final: Content[] = s.finalScore.trim()
    ? [{ text: `${t("result.finalScore")}: ${s.finalScore.trim()}`, style: "final" }]
    : [];

  const perCriterion: Content[] = criteria.flatMap((c): Content[] => {
    const g = gradeFor(s, c.id);
    if (!g) return [];
    const level = g.level != null ? levelsAscending(c)[g.level - 1] : undefined;
    const parts: Content[] = [{ text: c.name, style: "criterion" }];
    if (level?.description.trim())
      parts.push({
        text: [{ text: `${t("pdf.levelReached")}: `, bold: true }, level.description.trim()],
        margin: [0, 0, 0, 2],
      });
    if (g.suggestion.trim())
      parts.push({
        text: [{ text: `${t("result.suggestion")}: `, bold: true }, g.suggestion.trim()],
      });
    return parts;
  });

  const note: Content[] = s.teacherNote.trim()
    ? [{ text: t("result.teacherNote"), style: "section" }, { text: s.teacherNote.trim() }]
    : [];

  const answer: Content[] = [
    { text: t("pdf.answer"), style: "section" },
    { text: t("pdf.markedHint"), style: "muted", margin: [0, 0, 0, 4] },
    { text: markedAnswer(s.answer, markedRanges(s)), style: "answer" },
  ];

  return [
    ...head,
    scores,
    ...final,
    ...(perCriterion.length ? [{ text: t("pdf.feedback"), style: "section" } as Content] : []),
    ...perCriterion,
    ...note,
    ...answer,
  ];
}

/** A document with one student per page (a single student for a per-student file). */
export function feedbackDoc(t: TFunction, task: Task, students: Student[], date: string) {
  const content: Content[] = students.flatMap((s, i) => {
    const pages = studentContent(t, task, s, date);
    if (i > 0) {
      const [first, ...rest] = pages;
      return [{ stack: [first as Content], pageBreak: "before" } as Content, ...rest];
    }
    return pages;
  });
  const doc: TDocumentDefinitions = {
    info: { title: task.name || t("tasks.untitled"), creator: "Qoreksian" },
    pageSize: "A4",
    pageMargins: [48, 48, 48, 48],
    content,
    defaultStyle: { fontSize: 10.5, lineHeight: 1.25 },
    styles: {
      title: { fontSize: 11, color: MUTED },
      name: { fontSize: 16, bold: true },
      muted: { fontSize: 9, color: MUTED },
      final: { fontSize: 13, bold: true, margin: [0, 2, 0, 0] },
      section: { fontSize: 12, bold: true, margin: [0, 12, 0, 4] },
      criterion: { bold: true, margin: [0, 6, 0, 2] },
      answer: { lineHeight: 1.4 },
    },
  };
  return doc;
}

/** pdfmake is large: loaded only when a PDF is made. */
export async function pdfBytes(doc: TDocumentDefinitions): Promise<Uint8Array> {
  const [{ default: pdfMake }, { default: vfs }] = await Promise.all([
    import("pdfmake/build/pdfmake"),
    import("pdfmake/build/vfs_fonts"),
  ]);
  pdfMake.addVirtualFileSystem(vfs);
  const buf = await pdfMake.createPdf(doc).getBuffer();
  return new Uint8Array(buf);
}

/** File names for a folder of PDFs: number and name, unique, safe on Windows. */
export function pdfFileNames(students: Student[], fallback: string): string[] {
  const used = new Map<string, number>();
  return students.map((s, i) => {
    const num = s.number.trim() || String(i + 1);
    const base = `${num.padStart(2, "0")} ${s.name || fallback}`
      .replace(/[\\/:*?"<>|]/g, "")
      // Tabs, newlines and other control characters become spaces.
      .replace(/[\s\p{Cc}]+/gu, " ")
      .trim()
      .slice(0, 80);
    const n = (used.get(base.toLowerCase()) ?? 0) + 1;
    used.set(base.toLowerCase(), n);
    return `${n > 1 ? `${base} (${n})` : base}.pdf`;
  });
}
