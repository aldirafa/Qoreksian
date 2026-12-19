import { Loader2, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { describeError } from "@/lib/errors";
import { BadAnswerError } from "./grade";
import { type Job, useGrading } from "./session";

/** What the AI is doing right now, how long it has taken, and a way to stop it. */
export function JobStatus({ job }: { job: Job }) {
  const { t } = useTranslation();
  const { cancel } = useGrading();
  const [started] = useState(() => Date.now());
  const [now, setNow] = useState(started);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const seconds = Math.round((now - started) / 1000);

  let text: string;
  if (job.kind === "grade")
    text = t(job.pass === 2 ? "job.gradeSecond" : "job.grade", {
      index: job.index + 1,
      total: job.total,
    });
  else text = t(`job.${job.kind}`);

  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-md bg-muted p-3 text-sm"
      role="status"
    >
      <Loader2 className="size-4 animate-spin" aria-hidden />
      <span className="font-medium">{text}</span>
      <span className="text-muted-foreground">
        {t("job.elapsed", { seconds })}
        {"chars" in job && job.chars > 0 && ` · ${t("job.chars", { count: job.chars })}`}
      </span>
      <Button variant="outline" size="sm" className="ml-auto" onClick={() => void cancel()}>
        <Square />
        {t("common.stop")}
      </Button>
    </div>
  );
}

/** A teacher-friendly message for errors from grading work. */
export function describeGradingError(t: ReturnType<typeof useTranslation>["t"], e: unknown) {
  if (e instanceof BadAnswerError) return { message: t("errors.badAnswer"), detail: e.message };
  return describeError(t, e);
}
