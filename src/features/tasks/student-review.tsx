import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Images,
  Pencil,
  RefreshCw,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAiReady } from "@/features/ai/use-ai-ready";
import { RunNote } from "@/features/grading/job-status";
import { CopyExportButtons, ResultView } from "@/features/grading/result-view";
import type { GradeResult, Result } from "@/features/grading/session";
import { useAiOwner } from "@/lib/ai-lock";
import { confirmAction } from "@/lib/tauri";
import { useQueue } from "./queue";
import { QueueBar } from "./queue-bar";
import { useTasks } from "./store";
import { StatusBadge } from "./student-status";
import { fullyGraded, MAX_ANSWER_CHARS, type Student, studentStatus, type Task } from "./task";
import { PageList, TranscriptCheck } from "./transcript-check";

function asResult(task: Task, s: Student): GradeResult | null {
  if (!task.rubric) return null;
  return {
    kind: "rubric",
    question: task.question,
    answer: s.answer,
    studentName: s.name,
    rubric: task.rubric,
    criteria: s.result?.criteria ?? [],
    keywords: s.result?.keywords ?? [],
    complete: fullyGraded(task, s),
    finalScore: s.finalScore,
    teacherNote: s.teacherNote,
    run: s.result?.run,
  };
}

/** One student's result: check it, change it, mark it checked, move to the next. */
export function StudentReview({
  task,
  studentId,
  order,
  onOpen,
  onBack,
}: {
  task: Task;
  studentId: string;
  /** Students in the order the list showed them, for previous and next. */
  order: string[];
  onOpen: (id: string) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const { updateStudent } = useTasks();
  const { running, errors, start } = useQueue();
  const aiOwner = useAiOwner();
  const ai = useAiReady();
  const [editing, setEditing] = useState(false);
  const [showPages, setShowPages] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  // Next or previous: start reading the new student from the top.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the student changes
  useEffect(() => {
    setEditing(false);
    setShowPages(false);
    top.current?.scrollIntoView({ block: "start" });
  }, [studentId]);
  const s = task.students.find((x) => x.id === studentId);
  if (!s) return null;
  const status = studentStatus(task, s);
  const result = asResult(task, s);
  const grading = running?.taskId === task.id && running.studentId === s.id;
  const at = order.indexOf(s.id);
  const prev = at > 0 ? order[at - 1] : undefined;
  const next = at >= 0 && at < order.length - 1 ? order[at + 1] : undefined;
  const canGrade = ai.grade && aiOwner === null && !!task.rubric;
  const canRead = ai.read && aiOwner === null;
  const checkingText = (s.pages?.length ?? 0) > 0 && s.transcript !== "checked";
  const set = (change: (x: Student) => Student) => updateStudent(task.id, s.id, change);

  function onChange(r: Result) {
    if (r.kind !== "rubric") return;
    set((x) => ({
      ...x,
      result: x.result ? { ...x.result, criteria: r.criteria } : x.result,
      finalScore: r.finalScore,
      finalScoreManual: r.finalScore !== x.finalScore ? true : x.finalScoreManual,
      teacherNote: r.teacherNote,
    }));
  }

  async function regrade() {
    if (s?.result && !(await confirmAction(t("review.regradeConfirm")))) return;
    set((x) => ({ ...x, result: null, checked: false }));
    void start(task.id, [studentId], { first: true });
  }

  const nav = (
    <>
      <Button variant="ghost" disabled={!prev} onClick={() => prev && onOpen(prev)}>
        <ChevronLeft />
        {t("review.prev")}
      </Button>
      <Button variant="ghost" disabled={!next} onClick={() => next && onOpen(next)}>
        {t("review.next")}
        <ChevronRight />
      </Button>
    </>
  );

  return (
    <div ref={top} className="flex scroll-mt-4 flex-col gap-4">
      {(running?.taskId === task.id || errors[task.id] != null) && <QueueBar task={task} />}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" onClick={onBack}>
          <ArrowLeft />
          {t("review.back")}
        </Button>
        <span className="text-muted-foreground text-sm">
          {at >= 0 && t("review.position", { index: at + 1, total: order.length })}
        </span>
        <div className="ml-auto flex gap-1">{nav}</div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-3">
            {s.name || t("result.student")}
            <StatusBadge status={status} grading={grading} />
          </CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2">
              {t("students.name")}
              <Input
                value={s.name}
                onChange={(e) => set((x) => ({ ...x, name: e.target.value }))}
                className="h-8 w-56"
              />
            </label>
            <label className="flex items-center gap-2">
              {t("students.nis")}
              <Input
                value={s.nis}
                onChange={(e) => set((x) => ({ ...x, nis: e.target.value }))}
                className="h-8 w-36"
              />
            </label>
          </CardDescription>
          {s.result?.run && !grading && <RunNote run={s.result.run} />}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {checkingText ? (
            <TranscriptCheck
              taskId={task.id}
              student={s}
              reading={grading}
              canRead={canRead}
              onRead={() => {
                set((x) => ({ ...x, transcript: undefined, result: null, checked: false }));
                void start(task.id, [studentId], { first: true });
              }}
              onConfirm={(answer) => {
                set((x) => ({ ...x, answer, transcript: "checked", result: null, checked: false }));
              }}
            />
          ) : editing || !s.answer.trim() ? (
            <AnswerEditor
              student={s}
              onSave={(answer) => {
                set((x) => ({ ...x, answer, result: null, checked: false }));
                setEditing(false);
              }}
              onCancel={s.answer.trim() ? () => setEditing(false) : undefined}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={grading}
                onClick={() => setEditing(true)}
              >
                <Pencil />
                {t("review.editAnswer")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!canGrade || status === "tooLong"}
                onClick={regrade}
              >
                <RefreshCw />
                {s.result ? t("review.regrade") : t("review.grade")}
              </Button>
              {(s.pages?.length ?? 0) > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setShowPages(!showPages)}>
                  <Images />
                  {showPages ? t("transcript.hidePages") : t("transcript.showPages")}
                </Button>
              )}
            </div>
          )}
          {showPages && !checkingText && s.pages && <PageList taskId={task.id} pages={s.pages} />}
          {status === "tooLong" && (
            <p className="text-destructive text-sm">
              {t("review.tooLong", { max: MAX_ANSWER_CHARS.toLocaleString() })}
            </p>
          )}
          {result && !checkingText && !editing && s.answer.trim() && !s.result && !grading && (
            <p className="whitespace-pre-wrap rounded-md border bg-muted/40 p-3 text-sm leading-relaxed">
              {s.answer}
            </p>
          )}
          {result && !checkingText && !editing && s.answer.trim() && (s.result || grading) && (
            <ResultView
              result={result}
              running={grading}
              onChange={onChange}
              finalScoreNote={t("review.finalScoreNote")}
              actions={
                <>
                  <Button
                    variant={s.checked ? "secondary" : "default"}
                    disabled={!s.result}
                    onClick={() => {
                      set((x) => ({ ...x, checked: !x.checked }));
                      if (!s.checked && next) onOpen(next);
                    }}
                  >
                    {s.checked ? <CheckCircle2 /> : <Circle />}
                    {s.checked ? t("review.checked") : t("review.markChecked")}
                  </Button>
                  {s.result && <CopyExportButtons result={result} />}
                  <div className="ml-auto flex gap-1">{nav}</div>
                </>
              }
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function AnswerEditor({
  student,
  onSave,
  onCancel,
}: {
  student: Student;
  onSave: (answer: string) => void;
  onCancel?: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(student.answer);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <span className="font-medium">{t("answer.label")}</span>
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("answer.placeholder")}
        className="min-h-48"
      />
      {student.result && <p className="text-muted-foreground">{t("review.editClears")}</p>}
      <div className="flex gap-2">
        <Button
          disabled={!text.trim() || text === student.answer}
          onClick={async () => {
            if (student.result && !(await confirmAction(t("review.editConfirm")))) return;
            onSave(text);
          }}
        >
          {t("review.saveAnswer")}
        </Button>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            {t("common.cancel")}
          </Button>
        )}
      </div>
    </div>
  );
}
