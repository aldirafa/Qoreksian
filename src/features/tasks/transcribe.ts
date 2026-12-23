/**
 * Reads photos of handwritten answers with the AI: one page at a time, the words exactly
 * as the student wrote them. The teacher checks the transcript before it is graded.
 */
import { chat } from "@/features/ai/client";
import type { ChatResult } from "@/lib/api";

/**
 * Longest side of a page sent to the AI, in pixels. Handwriting stays readable, and on a
 * CPU a smaller picture is read much faster (half the time of 1754 px with Ringan).
 */
export const PAGE_MAX_SIDE = 1280;

/** Written where a word cannot be read; the teacher looks these up on the photo. */
export const UNREADABLE = "[?]";

export type TranscribeOptions = {
  /** Language the essay is written in. */
  language: string;
  /** This page's place in the student's pages, from 1. */
  page: number;
  pages: number;
};

export function transcribePrompt({ language, page, pages }: TranscribeOptions) {
  return [
    `Ini foto halaman ${page} dari ${pages} jawaban esai tulisan tangan seorang siswa, dalam ${language}.`,
    "Salin semua tulisan siswa persis seperti tertulis, kata demi kata.",
    "Salinan ini dipakai guru untuk menilai, termasuk ejaan, jadi kesalahan ejaan dan salah tulis siswa wajib disalin apa adanya, huruf demi huruf, walaupun kata itu terlihat salah.",
    "Jangan membetulkan apa pun, dan jangan menambah, meringkas, atau menjawab soal.",
    "Satu paragraf ditulis dalam satu baris; pisahkan paragraf dengan baris kosong.",
    "Abaikan tulisan yang dicoret, teks soal yang tercetak, serta nama dan kelas di kepala lembar.",
    `Tulis ${UNREADABLE} untuk kata yang tidak terbaca.`,
    "Balas hanya dengan salinan tulisannya.",
  ].join(" ");
}

/** The model's reply without a code fence or quotes around it. */
export function cleanTranscript(text: string) {
  let t = text.trim();
  const fence = /^```[a-z]*\n([\s\S]*?)\n?```$/i.exec(t);
  if (fence?.[1] !== undefined) t = fence[1].trim();
  if (/^["“].*["”]$/s.test(t)) t = t.slice(1, -1).trim();
  return t
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

/** The pages of one answer as one text, in order. */
export function joinPages(texts: string[]) {
  return texts
    .map((t) => t.trim())
    .filter(Boolean)
    .join("\n\n");
}

export function unreadableCount(text: string) {
  return text.split(UNREADABLE).length - 1;
}

/** Reads one page. `image` is a data URL of a JPEG. */
export async function transcribePage(
  image: string,
  opts: TranscribeOptions,
): Promise<{ text: string; result: ChatResult }> {
  const result = await chat("read", {
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: transcribePrompt(opts) },
          { type: "image_url", image_url: { url: image } },
        ],
      },
    ],
    // About 3 handwritten pages' worth of words; a page that runs on is cut off here.
    maxTokens: 2000,
    cachePrompt: false,
  });
  return { text: cleanTranscript(result.content), result };
}
