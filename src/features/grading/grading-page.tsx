import { Loader2, Play, Power, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAiReady } from "@/features/ai/use-ai-ready";
import { EngineStateBadge, GpuCheckNote } from "@/features/models/engine-card";
import { useAiOwner } from "@/lib/ai-lock";
import { api } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { preferences } from "@/lib/preferences";
import { describeGradingError, JobStatus, RunNote } from "./job-status";
import { LanguageInput, OptionsSection } from "./options-section";
import { CopyExportButtons, ResultView } from "./result-view";
import { rubricProblems } from "./rubric";
import { ErrorAlert, RubricSection } from "./rubric-section";
import { useGrading } from "./session";

function wordCount(text: string) {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/** Grade one student's answer to one question against one rubric. */
export function GradingPage({ onGoToModels }: { onGoToModels: () => void }) {
  const { t } = useTranslation();
  const { refreshEngine } = useAppState();
  const { settings, update, job, result, setResult, run } = useGrading();
  const aiOwner = useAiOwner();
  const queueRunning = aiOwner === "queue";
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const ready = useAiReady().grade;
  const busy = job !== null;
  const gradingJob = job?.kind === "grade" || job?.kind === "feedback" ? job : null;
  // Question and answer stay editable while the AI reads a rubric.
  const grading = gradingJob !== null;

  // The run button sits below a long form: bring the progress, then the result, into view.
  const statusRef = useRef<HTMLDivElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const wasGrading = useRef(false);
  useEffect(() => {
    if (grading && !wasGrading.current) {
      statusRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else if (!grading && wasGrading.current) {
      resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    wasGrading.current = grading;
  }, [grading]);

  // "Next answer" clears the result: go back up to the empty answer box.
  const answerRef = useRef<HTMLDivElement>(null);
  const hadResult = useRef(false);
  useEffect(() => {
    if (!result && hadResult.current && !busy) {
      answerRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    hadResult.current = result !== null;
  }, [result, busy]);

  const rubricOk =
    settings.mode === "feedbackOnly" ||
    (settings.rubric !== null && rubricProblems(settings.rubric).length === 0);
  const canRun = ready && !busy && !queueRunning && rubricOk && settings.answer.trim().length > 0;

  async function start() {
    setError(null);
    try {
      await run();
    } catch (e) {
      setError(describeGradingError(t, e));
    } finally {
      // The engine may have moved to the CPU after a GPU fault.
      await refreshEngine();
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-semibold text-2xl">{t("grading.title")}</h2>
        <p className="text-muted-foreground">{t("grading.desc")}</p>
      </div>

      {!ready && <EngineNeeded onGoToModels={onGoToModels} />}

      <Step n={1} title={t("question.title")} desc={t("question.desc")}>
        <fieldset className="flex flex-col gap-3" disabled={grading}>
          <Textarea
            aria-label={t("question.label")}
            placeholder={t("question.placeholder")}
            value={settings.question}
            onChange={(e) => update({ question: e.target.value })}
          />
          <LanguageInput
            id="essay-language"
            label={t("question.essayLanguage")}
            value={settings.essayLanguage}
            onChange={(essayLanguage) => update({ essayLanguage })}
          />
        </fieldset>
      </Step>

      <Step n={2} title={t("rubric.title")} desc={t("rubric.desc")}>
        <RubricSection engineReady={ready && !queueRunning} />
      </Step>

      <Step ref={answerRef} n={3} title={t("answer.title")} desc={t("answer.desc")}>
        <fieldset className="flex flex-col gap-3" disabled={grading}>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">
              {t("answer.name")}{" "}
              <span className="font-normal text-muted-foreground">({t("common.optional")})</span>
            </span>
            <Input
              value={settings.studentName}
              onChange={(e) => update({ studentName: e.target.value })}
              className="max-w-sm"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm" htmlFor="answer">
            <span className="font-medium">{t("answer.label")}</span>
            <Textarea
              id="answer"
              placeholder={t("answer.placeholder")}
              value={settings.answer}
              onChange={(e) => update({ answer: e.target.value })}
              className="min-h-48"
            />
            <span className="text-muted-foreground text-xs">
              {t("answer.words", { count: wordCount(settings.answer) })}
            </span>
          </label>
        </fieldset>
      </Step>

      <Step n={4} title={t("options.title")}>
        <OptionsSection />
      </Step>

      <div ref={statusRef} className="flex flex-col gap-3">
        {gradingJob ? (
          <JobStatus job={gradingJob} />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button size="lg" disabled={!canRun} onClick={() => void start()}>
              <Play />
              {settings.mode === "feedbackOnly" ? t("grading.runFeedback") : t("grading.run")}
            </Button>
            {!canRun && !busy && (
              <span className="text-muted-foreground text-sm">
                {!ready
                  ? t("grading.needEngine")
                  : queueRunning
                    ? t("grading.queueRunning")
                    : !rubricOk
                      ? t("grading.needRubric")
                      : t("grading.needAnswer")}
              </span>
            )}
          </div>
        )}
        <ErrorAlert error={error} />
      </div>

      {result && (
        <Card ref={resultRef} className="scroll-mt-4">
          <CardHeader>
            <CardTitle>{t("result.title")}</CardTitle>
            <CardDescription>{t("result.desc")}</CardDescription>
            {result.run && !grading && <RunNote run={result.run} />}
          </CardHeader>
          <CardContent>
            <ResultView
              result={result}
              running={gradingJob !== null}
              onChange={setResult}
              actions={
                <>
                  <CopyExportButtons result={result} />
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setResult(null);
                      update({ answer: "", studentName: "" });
                      document.getElementById("answer")?.focus();
                    }}
                  >
                    <RotateCcw />
                    {t("result.next")}
                  </Button>
                </>
              }
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function Step({
  n,
  title,
  desc,
  children,
  ref,
}: {
  n: number;
  title: string;
  desc?: string;
  children: React.ReactNode;
  ref?: React.Ref<HTMLDivElement>;
}) {
  return (
    <Card ref={ref} className="scroll-mt-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-3">
          <span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground text-sm">
            {n}
          </span>
          {title}
        </CardTitle>
        {desc && <CardDescription>{desc}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Starts the AI engine from here, so the teacher need not visit the models page. */
export function EngineNeeded({ onGoToModels }: { onGoToModels: () => void }) {
  const { t } = useTranslation();
  const { models, engine, hardware, setEngine, refreshEngine } = useAppState();
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const installed = models.filter((m) => m.installed);
  const model =
    installed.find((m) => m.spec.id === engine?.modelId) ??
    installed.find((m) => m.spec.tier === hardware?.recommendedTier) ??
    installed[0];
  const starting = engine?.state === "starting";

  async function start() {
    if (!model) return;
    setError(null);
    const mode = preferences.acceleratorMode();
    // engine_start returns only once the model is loaded: show "starting" meanwhile.
    setEngine({
      state: "starting",
      modelId: model.spec.id,
      loadMs: null,
      memoryBytes: null,
      accelerator: { backend: null, device: null, memoryMib: null },
      mode,
      onGpu: false,
      gpuCheck: null,
      error: null,
    });
    try {
      setEngine(await api.engineStart(model.spec.id, mode));
    } catch (e) {
      setError(describeGradingError(t, e));
      await refreshEngine();
    }
  }

  return (
    <Card className="ring-2 ring-primary/40">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {t("home.engine")} <EngineStateBadge status={engine} />
        </CardTitle>
        <CardDescription>
          {model ? t("grading.engineOff", { model: model.spec.displayName }) : t("engine.noModel")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {model && (
            <Button disabled={starting} onClick={() => void start()}>
              {starting ? <Loader2 className="animate-spin" /> : <Power />}
              {starting ? t("engine.state.starting") : t("engine.start")}
            </Button>
          )}
          <Button variant="outline" onClick={onGoToModels}>
            {t("nav.models")}
          </Button>
        </div>
        {starting && <p className="text-muted-foreground text-sm">{t("engine.loadingHint")}</p>}
        {engine && <GpuCheckNote status={engine} />}
        <ErrorAlert error={error} />
      </CardContent>
    </Card>
  );
}
