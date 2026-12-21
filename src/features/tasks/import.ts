/**
 * Turning rows of an answer file (often a Google Form export) into students: which
 * column is which, and how the rows fit students already in the task.
 */
import type { ImportColumns } from "@/lib/preferences";
import { MAX_ANSWER_CHARS, newStudent, type Student, sameName } from "./task";

/** Column index for each field; -1 when the file has no such column. */
export type ColumnMap = { name: number; nis: number; number: number; answer: number };

export type ImportedRow = { name: string; nis: string; number: string; answer: string };

const NAME = /nama/i;
const NIS = /\bnisn?\b|nomor induk/i;
const NUMBER = /absen|^no\.?$|^nomor$|^no\.? urut/i;
/** Google Form columns that are never the answer. */
const NOT_ANSWER = /timestamp|stempel waktu|cap waktu|e-?mail|alamat surel|kelas|skor|score/i;

/** "A", "B", … "AA", as Excel names columns. */
export function columnLetter(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26))
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Headings of the first row, or "Kolom A", … when the file has none. */
export function headings(rows: string[][], hasHeader: boolean, columnWord: string): string[] {
  const width = Math.max(0, ...rows.map((r) => r.length));
  return Array.from({ length: width }, (_, i) =>
    hasHeader && rows[0]?.[i]?.trim() ? rows[0][i].trim() : `${columnWord} ${columnLetter(i)}`,
  );
}

/**
 * Guesses the columns: the headings picked last time if this file has them, then
 * headings that say "nama", "NIS" or "absen", and for the answer the column with the
 * longest text.
 */
export function guessColumns(
  heads: string[],
  body: string[][],
  remembered: ImportColumns = {},
): ColumnMap {
  const find = (re: RegExp, skip: number[] = []) =>
    heads.findIndex((h, i) => !skip.includes(i) && re.test(h));
  const recall = (h?: string) => (h ? heads.indexOf(h) : -1);

  let name = recall(remembered.name);
  if (name < 0) name = find(NAME);
  let nis = recall(remembered.nis);
  if (nis < 0) nis = find(NIS, [name]);
  let number = recall(remembered.number);
  if (number < 0) number = find(NUMBER, [name, nis]);
  let answer = recall(remembered.answer);
  if (answer < 0) {
    const taken = [name, nis, number];
    let best = 0;
    heads.forEach((h, i) => {
      if (taken.includes(i) || NOT_ANSWER.test(h)) return;
      const lengths = body.map((r) => r[i]?.length ?? 0);
      const mean = lengths.reduce((a, b) => a + b, 0) / Math.max(1, lengths.length);
      if (mean > best) {
        best = mean;
        answer = i;
      }
    });
  }
  return { name, nis, number, answer };
}

export function readRows(body: string[][], map: ColumnMap): ImportedRow[] {
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  return body
    .map((r) => ({
      name: cell(r, map.name).replace(/\s+/g, " "),
      nis: cell(r, map.nis),
      number: cell(r, map.number),
      answer: cell(r, map.answer),
    }))
    .filter((r) => r.name || r.answer);
}

/** The student a row belongs to: same NIS if both have one, else the same name. */
function matchFor(row: ImportedRow, students: Student[]): Student | undefined {
  if (row.nis) {
    const byNis = students.find((s) => s.nis && s.nis === row.nis);
    if (byNis) return byNis;
  }
  return students.find((s) => sameName(s.name, row.name));
}

export type ImportPlan = {
  /** New students to add. */
  added: Student[];
  /** Students already in the task (from a class list) who get their answer. */
  filled: { student: Student; answer: string }[];
  /** Rows for students who already have an answer: left alone. */
  kept: ImportedRow[];
  empty: ImportedRow[];
  tooLong: ImportedRow[];
  noName: ImportedRow[];
  /** Names that appear more than once in the file. */
  duplicates: string[];
};

export function planImport(rows: ImportedRow[], students: Student[]): ImportPlan {
  const plan: ImportPlan = {
    added: [],
    filled: [],
    kept: [],
    empty: [],
    tooLong: [],
    noName: [],
    duplicates: [],
  };
  const seen: string[] = [];
  for (const row of rows) {
    if (!row.name) {
      plan.noName.push(row);
      continue;
    }
    if (seen.some((n) => sameName(n, row.name))) {
      if (!plan.duplicates.some((n) => sameName(n, row.name))) plan.duplicates.push(row.name);
    } else seen.push(row.name);
    if (!row.answer) plan.empty.push(row);
    else if (row.answer.length > MAX_ANSWER_CHARS) plan.tooLong.push(row);

    const match = matchFor(row, students);
    if (match) {
      if (match.answer.trim() || !row.answer) plan.kept.push(row);
      else plan.filled.push({ student: match, answer: row.answer });
    } else {
      plan.added.push(newStudent(row));
    }
  }
  return plan;
}

/** The task's students after the import. */
export function applyImport(students: Student[], plan: ImportPlan): Student[] {
  const answers = new Map(plan.filled.map((f) => [f.student.id, f.answer]));
  return [
    ...students.map((s) => {
      const answer = answers.get(s.id);
      return answer ? { ...s, answer, result: null, checked: false } : s;
    }),
    ...plan.added,
  ];
}
