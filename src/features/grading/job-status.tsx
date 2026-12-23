import { Loader2, Square } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { onlineModelLabel } from "@/features/ai/client";
import { AiError } from "@/features/ai/providers";
import { useAppState } from "@/lib/app-state";
import { describeError } from "@/lib/errors";
import { BadAnswerError } from "./grade";
import { type GradeRun, type Job, type RubricRun, useGrading } from "./session";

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
  if (e instanceof AiError)
    return {
      message: t(`onlineAi.error.${e.code}`),
      detail:
        e.detail && !["noKey", "noConsent", "cancelled"].includes(e.code) ? e.detail : undefined,
    };
  return describeError(t, e);
}

/** "1 menit 12 detik" or "45 detik". */
export function formatDuration(t: ReturnType<typeof useTranslation>["t"], ms: number) {
  const total = Math.max(1, Math.round(ms / 1000));
  if (total >= 3600) {
    const all = Math.round(total / 60);
    return t("job.hoursMinutes", { hours: Math.floor(all / 60), minutes: all % 60 });
  }
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes ? t("job.minutesSeconds", { minutes, seconds }) : t("job.seconds", { seconds });
}

/**
 * A time still to come, rounded so it does not jump about: to the minute under an hour (at least one),
 * to five minutes above.
 */
export function formatEstimate(t: ReturnType<typeof useTranslation>["t"], ms: number) {
  const minutes = ms / 60000;
  if (minutes < 60) return t("job.minutes", { minutes: Math.max(1, Math.round(minutes)) });
  const all = Math.round(minutes / 5) * 5;
  const hours = Math.floor(all / 60);
  const rest = all % 60;
  return rest ? t("job.hoursMinutes", { hours, minutes: rest }) : t("job.hours", { hours });
}

/** After the AI is done: how long it took and with which model, for the teacher's records. */
export function RunNote({ run }: { run: RubricRun | GradeRun }) {
  const { t } = useTranslation();
  const { models } = useAppState();
  const model = models.find((m) => m.spec.id === run.modelId)?.spec;
  const parts = [
    t("by" in run ? `job.done.${run.by}` : "job.done.grade", { time: formatDuration(t, run.ms) }),
  ];
  const online = onlineModelLabel(run.modelId);
  if (model) parts.push(`${t(`tier.${model.tier}`)} (${model.displayName})`);
  else if (online) parts.push(online);
  if ("style" in run) {
    parts.push(t(`feedback.${run.style}.name`));
    if (run.consistency) parts.push(t("options.consistency"));
  }
  return <span className="text-muted-foreground text-sm">{parts.join(" · ")}</span>;
}
