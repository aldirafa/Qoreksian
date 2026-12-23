import {
  BookOpenCheck,
  ImageOff,
  Loader2,
  RefreshCw,
  ScanText,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { confirmAction } from "@/lib/tauri";
import { cn } from "@/lib/utils";
import { type AnswerPage, pageUrl } from "./pages";
import type { Student } from "./task";
import { UNREADABLE, unreadableCount } from "./transcribe";

/** One page of a handwritten answer; click to see it at full size. */
export function PageImage({ taskId, page }: { taskId: string; page: AnswerPage }) {
  const { t } = useTranslation();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    let gone = false;
    setFailed(false);
    pageUrl(taskId, page.id)
      .then((u) => !gone && setUrl(u))
      .catch(() => !gone && setFailed(true));
    return () => {
      gone = true;
    };
  }, [taskId, page.id]);

  if (failed)
    return (
      <p className="flex items-center gap-2 rounded-md border p-3 text-muted-foreground text-sm">
        <ImageOff className="size-4" />
        {t("transcript.pageMissing", { name: page.source })}
      </p>
    );
  return (
    <figure className="flex flex-col gap-1">
      <div className={cn("overflow-auto rounded-md border bg-muted/40", zoom && "max-h-[80vh]")}>
        {url ? (
          <button
            type="button"
            className={cn("block", zoom ? "cursor-zoom-out" : "w-full cursor-zoom-in")}
            onClick={() => setZoom(!zoom)}
            aria-label={zoom ? t("transcript.zoomOut") : t("transcript.zoomIn")}
          >
            <img
              src={url}
              alt={page.source}
              className={zoom ? "max-w-none" : "h-auto w-full"}
              draggable={false}
            />
          </button>
        ) : (
          <div className="flex h-64 items-center justify-center">
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )}
      </div>
      <figcaption className="flex items-center gap-1 text-muted-foreground text-xs">
        {zoom ? <ZoomOut className="size-3" /> : <ZoomIn className="size-3" />}
        {page.source}
      </figcaption>
    </figure>
  );
}

export function PageList({ taskId, pages }: { taskId: string; pages: AnswerPage[] }) {
  return (
    <div className="flex flex-col gap-3">
      {pages.map((p) => (
        <PageImage key={p.id} taskId={taskId} page={p} />
      ))}
    </div>
  );
}

/**
 * The photos of a handwritten answer next to what the AI read. The teacher fixes the
 * text and confirms it; only then is it graded.
 */
export function TranscriptCheck({
  taskId,
  student,
  reading,
  canRead,
  onRead,
  onConfirm,
}: {
  taskId: string;
  student: Student;
  /** The AI is reading this student's pages now. */
  reading: boolean;
  canRead: boolean;
  onRead: () => void;
  onConfirm: (text: string) => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(student.answer);
  // A new transcript from the AI replaces what is in the box.
  useEffect(() => setText(student.answer), [student.answer]);
  const pages = student.pages ?? [];
  const read = student.transcript === "read";
  const unreadable = unreadableCount(text);

  async function readAgain() {
    if (text.trim() && !(await confirmAction(t("transcript.readAgainConfirm")))) return;
    onRead();
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="rounded-md border bg-muted/40 p-3">
        <p className="font-medium">
          {read ? t("transcript.checkTitle") : t("transcript.toReadTitle")}
        </p>
        <p className="text-muted-foreground">
          {read ? t("transcript.checkDesc") : t("transcript.toReadDesc")}
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <PageList taskId={taskId} pages={pages} />
        <div className="flex flex-col gap-2 lg:sticky lg:top-4 lg:self-start">
          <span className="font-medium">{t("transcript.text")}</span>
          {reading ? (
            <p className="flex items-center gap-2 rounded-md border p-3 text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              {t("transcript.reading")}
            </p>
          ) : (
            <Textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t("transcript.placeholder")}
              className="min-h-80 leading-relaxed"
            />
          )}
          {unreadable > 0 && !reading && (
            <p className="text-amber-700 dark:text-amber-400">
              {t("transcript.unreadable", { count: unreadable, mark: UNREADABLE })}
            </p>
          )}
          <p className="text-muted-foreground">{t("transcript.spelling")}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={reading || !text.trim()} onClick={() => onConfirm(text.trim())}>
              <BookOpenCheck />
              {t("transcript.confirm")}
            </Button>
            <Button
              variant="outline"
              disabled={reading || !canRead}
              onClick={() => (read ? void readAgain() : onRead())}
            >
              {read ? <RefreshCw /> : <ScanText />}
              {read ? t("transcript.readAgain") : t("transcript.readNow")}
            </Button>
          </div>
          {!canRead && !reading && (
            <p className="text-muted-foreground">{t("transcript.needEngine")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
