/**
 * Answers as one or more files per student: Word, PDF or text files with typed answers,
 * and photos or scanned PDFs of handwritten ones. Files are matched to students by their
 * names ("01 Budi Santoso hal 2.jpg": no. absen 1, Budi Santoso, page 2).
 */
import { type Student, sameName } from "./task";

export const TEXT_EXTENSIONS = ["docx", "txt", "md"];
export const PHOTO_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "bmp", "gif"];
/** A PDF is typed text if it has any, else scanned pages. */
export const ANSWER_FILE_EXTENSIONS = [...TEXT_EXTENSIONS, "pdf", ...PHOTO_EXTENSIONS];

export type FileKind = "text" | "photo" | "pdf";

export type ParsedName = {
  /** What is left of the name: usually the student's name. */
  label: string;
  /** A short number in front: no. absen. */
  number: string | null;
  /** A long number in front: NIS or NISN. */
  nis: string | null;
  /** A page number at the end. */
  page: number | null;
};

export function fileKind(name: string): FileKind | null {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return "pdf";
  if (TEXT_EXTENSIONS.includes(ext)) return "text";
  if (PHOTO_EXTENSIONS.includes(ext)) return "photo";
  return null;
}

export function fileName(path: string) {
  return path.split(/[\\/]/).pop() ?? path;
}

export function parseFileName(name: string): ParsedName {
  let rest = name.replace(/\.[a-z0-9]{1,5}$/i, "").trim();
  let number: string | null = null;
  let nis: string | null = null;
  let page: number | null = null;

  const front = /^(\d+)(?:[\s._-]+|$)/.exec(rest);
  if (front?.[1]) {
    if (front[1].length >= 5) nis = front[1];
    else number = String(Number(front[1]));
    rest = rest.slice(front[0].length);
  }
  // "hal 2", "halaman 2", "page 2", "p2", "(2)", "_2", "-2" at the end, after a name.
  const back =
    /(?:[\s._-]+(?:hal(?:aman)?|page|pg|p|lembar|lbr)?[\s._-]*|\s*\()(\d{1,2})\)?$/i.exec(rest);
  if (back?.[1] && /\p{L}/u.test(rest.slice(0, back.index))) {
    page = Number(back[1]);
    rest = rest.slice(0, back.index);
  }
  const label = rest
    .replace(/[_.]+|\s-\s|-(?=\s)|(?<=\s)-/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { label, number, nis, page };
}

const words = (s: string) =>
  s
    .toLocaleLowerCase("id")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** The student a file belongs to, if exactly one fits. */
export function matchStudent(p: ParsedName, students: Student[]): Student | null {
  const one = (list: Student[]) => (list.length === 1 ? (list[0] ?? null) : null);
  if (p.nis) {
    const byNis = one(students.filter((s) => s.nis.trim() === p.nis));
    if (byNis) return byNis;
  }
  if (p.label) {
    const exact = one(students.filter((s) => sameName(s.name, p.label)));
    if (exact) return exact;
    // "budi" or "Budi S" for "Budi Santoso": every word of the file name starts a word
    // of the student's name.
    const want = words(p.label);
    const loose = one(
      students.filter((s) => {
        const have = words(s.name);
        return want.length > 0 && want.every((w) => have.some((h) => h.startsWith(w)));
      }),
    );
    if (loose) return loose;
  }
  if (p.number) {
    const byNumber = one(students.filter((s) => s.number.trim() === p.number));
    if (byNumber) return byNumber;
  }
  return null;
}

export type FileGroup = {
  /** Where the files go: an existing student, or a new one with this name. */
  studentId: string | null;
  name: string;
  number: string;
  nis: string;
  /** In page order. */
  paths: string[];
};

/** Files grouped per student, in the order of the student list, new students last. */
export function groupFiles(paths: string[], students: Student[]): FileGroup[] {
  const groups = new Map<string, FileGroup & { order: (number | null)[] }>();
  for (const path of paths) {
    const p = parseFileName(fileName(path));
    const s = matchStudent(p, students);
    const key = s
      ? s.id
      : `new:${p.nis ?? ""}|${p.label.toLocaleLowerCase("id") || fileName(path)}`;
    const g = groups.get(key) ?? {
      studentId: s?.id ?? null,
      name: s?.name ?? p.label,
      number: s?.number ?? p.number ?? "",
      nis: s?.nis ?? p.nis ?? "",
      paths: [],
      order: [],
    };
    g.paths.push(path);
    g.order.push(p.page);
    groups.set(key, g);
  }
  const collator = new Intl.Collator("id", { numeric: true, sensitivity: "base" });
  const position = (g: FileGroup) => {
    const i = students.findIndex((s) => s.id === g.studentId);
    return i < 0 ? students.length : i;
  };
  return [...groups.values()]
    .map(({ order, ...g }) => {
      const files = g.paths.map((path, i) => ({ path, page: order[i] ?? 0 }));
      files.sort((a, b) => a.page - b.page || collator.compare(fileName(a.path), fileName(b.path)));
      return { ...g, paths: files.map((f) => f.path) };
    })
    .sort((a, b) => position(a) - position(b) || collator.compare(a.name, b.name));
}
