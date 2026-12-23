import { useTranslation } from "react-i18next";
import { Textarea } from "@/components/ui/textarea";
import { Step } from "@/features/grading/grading-page";
import { LanguageInput, OptionsSection } from "@/features/grading/options-section";
import { RubricSection } from "@/features/grading/rubric-section";
import { GradingProvider, type Settings, useGrading } from "@/features/grading/session";
import { useAiOwner } from "@/lib/ai-lock";
import { useAppState } from "@/lib/app-state";
import { useQueue } from "./queue";
import { useTasks } from "./store";
import { calibrationCount, type Task } from "./task";

/** Question, rubric and options of a class task, with the sections of the grading page. */
export function TaskSetup({ task }: { task: Task }) {
  const { update } = useTasks();
  const initial: Partial<Settings> = {
    question: task.question,
    essayLanguage: task.essayLanguage,
    feedbackLanguage: task.feedbackLanguage,
    mode: "rubric",
    rubric: task.rubric,
    rubricUnsaved: task.rubricUnsaved ?? false,
    style: task.style,
    address: task.address,
    customAddress: task.customAddress,
    keywords: task.keywords,
    consistency: task.consistency,
  };
  return (
    <GradingProvider
      key={task.id}
      initial={initial}
      onChange={(s) =>
        update(task.id, (t) => ({
          ...t,
          question: s.question,
          essayLanguage: s.essayLanguage,
          feedbackLanguage: s.feedbackLanguage,
          rubric: s.rubric,
          rubricUnsaved: s.rubricUnsaved,
          style: s.style,
          address: s.address,
          customAddress: s.customAddress,
          keywords: s.keywords,
          consistency: s.consistency,
        }))
      }
    >
      <SetupSections task={task} />
    </GradingProvider>
  );
}

function SetupSections({ task }: { task: Task }) {
  const { t } = useTranslation();
  const { engine } = useAppState();
  const { settings, update, job } = useGrading();
  const { running } = useQueue();
  const aiOwner = useAiOwner();
  const ready = engine?.state === "ready";
  const graded = task.students.some((s) => s.result);
  const queueHere = running?.taskId === task.id;

  return (
    <div className="flex flex-col gap-6">
      <Step n={1} title={t("question.title")} desc={t("tasks.questionDesc")}>
        <fieldset className="flex flex-col gap-3" disabled={job !== null}>
          <Textarea
            aria-label={t("question.label")}
            placeholder={t("question.placeholder")}
            value={settings.question}
            onChange={(e) => update({ question: e.target.value })}
          />
          <LanguageInput
            id="task-essay-language"
            label={t("question.essayLanguage")}
            value={settings.essayLanguage}
            onChange={(essayLanguage) => update({ essayLanguage })}
          />
        </fieldset>
      </Step>
      <Step n={2} title={t("rubric.title")} desc={t("rubric.desc")}>
        <RubricSection engineReady={ready && aiOwner !== "queue"} locked={graded} forClass />
      </Step>
      <Step n={3} title={t("options.title")} desc={graded ? t("tasks.optionsLater") : undefined}>
        <OptionsSection disabled={queueHere} forClass />
        <CalibrationOption task={task} disabled={queueHere} />
      </Step>
    </div>
  );
}

/** Teacher-graded answers as examples for the AI (see calibrationExamples). */
function CalibrationOption({ task, disabled }: { task: Task; disabled: boolean }) {
  const { t } = useTranslation();
  const { update } = useTasks();
  const n = calibrationCount(task);
  return (
    <label className="mt-4 flex items-start gap-3 text-sm">
      <input
        type="checkbox"
        className="mt-1 accent-primary"
        disabled={disabled}
        checked={task.calibrate === true}
        onChange={(e) => update(task.id, (x) => ({ ...x, calibrate: e.target.checked }))}
      />
      <span className="flex flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2 font-medium">
          {t("calibration.option")}
          <span className="rounded-full border px-2 py-0.5 font-normal text-muted-foreground text-xs">
            {t("calibration.trial")}
          </span>
        </span>
        <span className="text-muted-foreground">{t("calibration.optionDesc")}</span>
        <span className="text-muted-foreground">{t("calibration.count", { count: n })}</span>
        <span>
          <span className="font-medium text-amber-700 dark:text-amber-400">
            {t("feedback.risks")}:
          </span>{" "}
          {t("calibration.risk")}
        </span>
        <span className="text-muted-foreground">{t("calibration.trialDesc")}</span>
      </span>
    </label>
  );
}
