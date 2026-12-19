/**
 * Finding text in a student's answer: the AI's quoted evidence (which must really be in
 * the answer) and the teacher's keywords (which must appear exactly).
 */

export type Span = { start: number; end: number };

const QUOTES: Record<string, string> = {
  "\u2018": "'",
  "\u2019": "'",
  "\u201C": '"',
  "\u201D": '"',
  "\u2013": "-",
  "\u2014": "-",
};

/**
 * Lowercased text with quotes unified and whitespace collapsed, plus for every character
 * kept the index it came from, so a match can be mapped back onto the original.
 */
function normalize(text: string, dropPunctuation: boolean) {
  let out = "";
  const map: number[] = [];
  let space = false;
  for (let i = 0; i < text.length; i++) {
    const raw = text.charAt(i);
    let ch = QUOTES[raw] ?? raw.toLowerCase();
    if (dropPunctuation && /[.,;:!?"'()[\]]/.test(ch)) ch = " ";
    if (/\s/.test(ch)) {
      if (!space && out.length > 0) {
        out += " ";
        map.push(i);
      }
      space = true;
      continue;
    }
    space = false;
    out += ch;
    map.push(i);
  }
  if (out.endsWith(" ")) {
    out = out.slice(0, -1);
    map.pop();
  }
  return { out, map };
}

function toSpan(map: number[], start: number, length: number): Span {
  return { start: map[start] ?? 0, end: (map[start + length - 1] ?? 0) + 1 };
}

/**
 * Where a quote appears in the answer, ignoring case, spacing and punctuation. A quote
 * with "..." in it must have every part present, in order. Null if it is not there
 * (the AI paraphrased or invented it).
 */
export function findQuote(answer: string, quote: string): Span[] | null {
  const hay = normalize(answer, true);
  const parts = quote
    .split(/\.{3}|…/)
    .map((p) => normalize(p, true).out)
    .filter((p) => p.length > 0);
  if (parts.length === 0) return null;
  const spans: Span[] = [];
  let from = 0;
  for (const part of parts) {
    const at = hay.out.indexOf(part, from);
    if (at < 0) return null;
    spans.push(toSpan(hay.map, at, part.length));
    from = at + part.length;
  }
  return spans;
}

const WORD = /[\p{L}\p{N}]/u;

/**
 * Every place a keyword appears as whole words, ignoring only case and spacing:
 * "banjir" matches "Banjir," but not "kebanjiran", and never a synonym.
 */
export function findKeyword(answer: string, keyword: string): Span[] {
  const hay = normalize(answer, false);
  const needle = normalize(keyword.trim(), false).out;
  if (!needle) return [];
  const spans: Span[] = [];
  let at = hay.out.indexOf(needle);
  while (at >= 0) {
    const before = hay.out[at - 1];
    const after = hay.out[at + needle.length];
    const edgeOk = (c: string | undefined) => c === undefined || !WORD.test(c);
    if (edgeOk(before) && edgeOk(after)) spans.push(toSpan(hay.map, at, needle.length));
    at = hay.out.indexOf(needle, at + 1);
  }
  return spans;
}

export type Mark = Span & { kind: "evidence" | "keyword" };

/** Splits the answer into plain and marked pieces for display; overlaps are merged. */
export function segments(text: string, marks: Mark[]) {
  const sorted = [...marks].sort((a, b) => a.start - b.start || b.end - a.end);
  const merged: Mark[] = [];
  for (const m of sorted) {
    const last = merged.at(-1);
    if (last && m.start < last.end) {
      last.end = Math.max(last.end, m.end);
      if (m.kind === "evidence") last.kind = "evidence";
    } else merged.push({ ...m });
  }
  const out: { text: string; kind: Mark["kind"] | null }[] = [];
  let pos = 0;
  for (const m of merged) {
    if (m.start > pos) out.push({ text: text.slice(pos, m.start), kind: null });
    out.push({ text: text.slice(m.start, m.end), kind: m.kind });
    pos = m.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), kind: null });
  return out;
}
