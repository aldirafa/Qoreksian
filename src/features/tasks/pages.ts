/**
 * Photos and scanned pages of handwritten answers: turned into JPEG pages small enough
 * for the AI to read quickly, kept with the task (src-tauri/src/pages.rs), and shown
 * next to the transcript.
 */
import { newId } from "@/features/grading/rubric";
import { api } from "@/lib/api";
import { PAGE_MAX_SIDE } from "./transcribe";

export type AnswerPage = {
  id: string;
  /** The file it came from, with the page number for a PDF. */
  source: string;
};

/**
 * Pages are kept a little larger than the AI reads them, so the teacher can zoom in on a
 * word when checking the transcript.
 */
const KEEP_MAX_SIDE = 2000;
const JPEG_QUALITY = 0.85;

async function toJpeg(source: CanvasImageSource, w: number, h: number, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
  );
  if (!blob) throw new Error("could not encode the page");
  return new Uint8Array(await blob.arrayBuffer());
}

/** The JPEG pages of a photo (one) or a scanned PDF (one per PDF page). */
export async function pagesOfFile(
  path: string,
  name: string,
): Promise<{ source: string; jpeg: Uint8Array }[]> {
  const bytes = new Uint8Array(await api.pickedFile(path));
  if (name.toLowerCase().endsWith(".pdf")) return pdfPages(bytes, name);
  // EXIF orientation is applied, so a phone photo taken upright stays upright.
  const bitmap = await createImageBitmap(new Blob([bytes]), { imageOrientation: "from-image" });
  try {
    return [
      { source: name, jpeg: await toJpeg(bitmap, bitmap.width, bitmap.height, KEEP_MAX_SIDE) },
    ];
  } finally {
    bitmap.close();
  }
}

async function pdfPages(bytes: Uint8Array, name: string) {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const loading = pdfjs.getDocument({ data: bytes });
  const doc = await loading.promise;
  try {
    const out: { source: string; jpeg: Uint8Array }[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const scale = KEEP_MAX_SIDE / Math.max(base.width, base.height);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, viewport, background: "#fff" }).promise;
      out.push({
        source: doc.numPages > 1 ? `${name} (${i})` : name,
        jpeg: await toJpeg(canvas, canvas.width, canvas.height, KEEP_MAX_SIDE),
      });
      page.cleanup();
    }
    return out;
  } finally {
    await loading.destroy();
  }
}

/** Saves pages with the task and returns them as the student keeps them. */
export async function savePages(
  taskId: string,
  pages: { source: string; jpeg: Uint8Array }[],
): Promise<AnswerPage[]> {
  const saved: AnswerPage[] = [];
  for (const p of pages) {
    const id = newId();
    await api.pageSave(taskId, id, p.jpeg);
    saved.push({ id, source: p.source });
  }
  return saved;
}

const urls = new Map<string, Promise<string>>();

/** An object URL to show a page; made once per page. */
export function pageUrl(taskId: string, pageId: string) {
  const key = `${taskId}/${pageId}`;
  let url = urls.get(key);
  if (!url) {
    url = api
      .pageLoad(taskId, pageId)
      .then((b) => URL.createObjectURL(new Blob([b], { type: "image/jpeg" })));
    url.catch(() => urls.delete(key));
    urls.set(key, url);
  }
  return url;
}

/** A page as the AI reads it: a data URL of a JPEG no larger than PAGE_MAX_SIDE. */
export async function pageForAi(taskId: string, pageId: string) {
  const blob = new Blob([await api.pageLoad(taskId, pageId)], { type: "image/jpeg" });
  const bitmap = await createImageBitmap(blob);
  try {
    const jpeg = await toJpeg(bitmap, bitmap.width, bitmap.height, PAGE_MAX_SIDE);
    let binary = "";
    for (let i = 0; i < jpeg.length; i += 0x8000)
      binary += String.fromCharCode(...jpeg.subarray(i, i + 0x8000));
    return `data:image/jpeg;base64,${btoa(binary)}`;
  } finally {
    bitmap.close();
  }
}
