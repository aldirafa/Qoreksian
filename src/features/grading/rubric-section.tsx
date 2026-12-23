import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  ClipboardPaste,
  FileUp,
  FolderOpen,
  LayoutTemplate,
  MessageSquareText,
  PenLine,
  Save,
  Sparkles,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { describeGradingError, JobStatus, RunNote } from "./job-status";
import { emptyRubric, type Rubric, rubricMax, rubricProblems } from "./rubric";
import { RubricEditor } from "./rubric-editor";
import { type RubricRun, useGrading } from "./session";
import { TEMPLATE_IDS, type TemplateId, templateInfo, templateRubric } from "./templates";

type ErrorInfo = { message: string; detail?: string } | null;

export function fileStem(path: string) {
  const name = path.split(/[\\/]/).pop() ?? path;
  return name.replace(/\.[^.]+$/, "");
}

export function ErrorAlert({ error }: { error: ErrorInfo }) {
  if (!error) return null;
  return (
    <Alert variant="destructive">
      <AlertDescription>
        <p>{error.message}</p>
        {error.detail && <p className="font-mono text-xs opacity-80">{error.detail}</p>}
      </AlertDescription>
    </Alert>
  );
}

/**
 * Choose, read, draft or write the rubric, then check and edit it. `locked`: results
 * were graded with this rubric, so it can no longer change. `forClass`: a class task,
 * which always grades with a rubric.
 */
export function RubricSection({
  engineReady,
  locked,
  forClass,
}: {
  engineReady: boolean;
  locked?: boolean;
  forClass?: boolean;
}) {
  const { t } = useTranslation();
  const { settings, update, setRubric, job } = useGrading();
  const [error, setError] = useState<ErrorInfo>(null);
  const busy = job !== null;
  const rubricJob = job && job.kind !== "grade" && job.kind !== "feedback" ? job : null;

  if (settings.mode === "feedbackOnly")
    return (
      <div className="flex flex-col gap-3">
        <Alert>
          <AlertDescription className="flex flex-col gap-1">
            <p className="font-medium">{t("noRubric.feedbackOnly.name")}</p>
            <p>{t("noRubric.feedbackOnly.active")}</p>
          </AlertDescription>
        </Alert>
        <Button
          variant="outline"
          className="self-start"
          disabled={busy}
          onClick={() => update({ mode: "rubric" })}
        >
          {t("noRubric.backToRubric")}
        </Button>
      </div>
    );

  if (settings.rubric)
    return (
      <LoadedRubric
        rubric={settings.rubric}
        unsaved={settings.rubricUnsaved}
        run={settings.rubricRun}
        disabled={busy || !!locked}
        locked={!!locked}
        onChange={(r) => update({ rubric: r })}
        onSaved={(r) => setRubric(r, true, settings.rubricRun ?? undefined)}
        onClose={() => setRubric(null)}
      />
    );

  return (
    <div className="flex flex-col gap-4">
      {rubricJob && <JobStatus job={rubricJob} />}
      {/* Stays mounted while the AI works, so pasted text survives a failed attempt. */}
      <div hidden={rubricJob !== null}>
        <RubricSources engineReady={engineReady} onError={setError} forClass={forClass} />
      </div>
      <ErrorAlert error={error} />
    </div>
  );
}

function RubricSources({
  engineReady,
  onError,
  forClass,
}: {
  engineReady: boolean;
  onError: (e: ErrorInfo) => void;
  forClass?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { settings, update, setRubric, importRubricFile, importRubricText, draftRubric } =
    useGrading();
  const [saved, setSaved] = useState<Rubric[]>([]);
  const [panel, setPanel] = useState<"paste" | "none" | null>(null);
  const [pasted, setPasted] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    void api.rubricsList<Rubric>().then(setSaved);
  }, []);

  async function attempt(work: () => Promise<void>) {
    onError(null);
    try {
      await work();
    } catch (e) {
      onError(describeGradingError(t, e));
    }
  }

  async function pickFile() {
    const picked = await openDialog({
      multiple: false,
      filters: [
        {
          name: t("rubric.fileTypes"),
          extensions: ["docx", "xlsx", "xls", "ods", "pdf", "txt"],
        },
      ],
    });
    if (typeof picked !== "string") return;
    await attempt(() => importRubricFile(picked, fileStem(picked)));
  }

  const needsEngine = !engineReady && (
    <p className="text-muted-foreground text-xs">{t("rubric.needsEngine")}</p>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {saved.length > 0 && (
          <>
            <FolderOpen className="size-4 text-muted-foreground" aria-hidden />
            <Select
              onValueChange={(id) => {
                const r = saved.find((x) => x.id === id);
                if (r) setRubric(r, true);
              }}
            >
              <SelectTrigger className="w-72" aria-label={t("rubric.pickSaved")}>
                <SelectValue placeholder={t("rubric.pickSaved")} />
              </SelectTrigger>
              <SelectContent>
                {saved.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name || t("rubric.untitled")}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        )}
        <LayoutTemplate className="size-4 text-muted-foreground" aria-hidden />
        <Select
          value=""
          onValueChange={(id) => setRubric(templateRubric(id as TemplateId, i18n.language))}
        >
          <SelectTrigger className="w-72" aria-label={t("templates.pick")}>
            <SelectValue placeholder={t("templates.pick")} />
          </SelectTrigger>
          <SelectContent>
            {TEMPLATE_IDS.map((id) => (
              <SelectItem key={id} value={id}>
                {templateInfo(id, i18n.language).name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <SourceButton
          icon={FileUp}
          title={t("rubric.upload")}
          desc={t("rubric.uploadDesc")}
          disabled={!engineReady}
          onClick={() => void pickFile()}
        />
        <SourceButton
          icon={ClipboardPaste}
          title={t("rubric.paste")}
          desc={t("rubric.pasteDesc")}
          active={panel === "paste"}
          disabled={!engineReady}
          onClick={() => setPanel(panel === "paste" ? null : "paste")}
        />
        <SourceButton
          icon={PenLine}
          title={t("rubric.manual")}
          desc={t("rubric.manualDesc")}
          onClick={() => setRubric({ ...emptyRubric(), question: settings.question })}
        />
        <SourceButton
          icon={MessageSquareText}
          title={t(forClass ? "noRubric.draft.name" : "noRubric.title")}
          desc={t(forClass ? "noRubric.draft.summary" : "noRubric.desc")}
          active={panel === "none"}
          onClick={() => setPanel(panel === "none" ? null : "none")}
        />
      </div>
      {needsEngine}

      {panel === "paste" && (
        <div className="flex flex-col gap-2">
          <Textarea
            aria-label={t("rubric.paste")}
            placeholder={t("rubric.pastePlaceholder")}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            className="min-h-40"
          />
          <Button
            className="self-start"
            disabled={!pasted.trim() || !engineReady}
            onClick={() => void attempt(() => importRubricText(pasted, ""))}
          >
            <Sparkles />
            {t("rubric.read")}
          </Button>
        </div>
      )}

      {panel === "none" && (
        <div className="grid gap-3 md:grid-cols-2">
          <ChoiceCard
            name={t("noRubric.draft.name")}
            summary={t("noRubric.draft.summary")}
            benefits={t("noRubric.draft.benefits")}
            risks={t("noRubric.draft.risks")}
            recommended
          >
            <Textarea
              aria-label={t("noRubric.draft.notes")}
              placeholder={t("noRubric.draft.notes")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-20 bg-background"
            />
            {!settings.question.trim() && (
              <p className="text-amber-700 text-xs dark:text-amber-400">
                {t("noRubric.draft.needQuestion")}
              </p>
            )}
            <Button
              disabled={!settings.question.trim() || !engineReady}
              onClick={() =>
                void attempt(() => draftRubric(notes, settings.question.trim().slice(0, 60)))
              }
            >
              <Sparkles />
              {t("noRubric.draft.action")}
            </Button>
          </ChoiceCard>
          {!forClass && (
            <ChoiceCard
              name={t("noRubric.feedbackOnly.name")}
              summary={t("noRubric.feedbackOnly.summary")}
              benefits={t("noRubric.feedbackOnly.benefits")}
              risks={t("noRubric.feedbackOnly.risks")}
            >
              <Button variant="outline" onClick={() => update({ mode: "feedbackOnly" })}>
                {t("noRubric.feedbackOnly.action")}
              </Button>
            </ChoiceCard>
          )}
        </div>
      )}
    </div>
  );
}

function SourceButton({
  icon: Icon,
  title,
  desc,
  active,
  disabled,
  onClick,
}: {
  icon: typeof FileUp;
  title: string;
  desc: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex items-start gap-3 rounded-lg border p-3 text-left text-sm transition-colors hover:bg-accent/50",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        active && "border-primary bg-accent",
      )}
    >
      <Icon className="mt-0.5 size-5 shrink-0" aria-hidden />
      <span className="flex flex-col gap-0.5">
        <span className="font-medium">{title}</span>
        <span className="text-muted-foreground">{desc}</span>
      </span>
    </button>
  );
}

function ChoiceCard({
  name,
  summary,
  benefits,
  risks,
  recommended,
  children,
}: {
  name: string;
  summary: string;
  benefits: string;
  risks: string;
  recommended?: boolean;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2 rounded-lg border p-4 text-sm">
      <p className="font-medium text-base">
        {name}
        {recommended && (
          <span className="ml-2 font-normal text-muted-foreground text-xs">
            ({t("noRubric.recommended")})
          </span>
        )}
      </p>
      <p className="text-muted-foreground">{summary}</p>
      <p>
        <span className="font-medium text-green-700 dark:text-green-400">
          {t("feedback.benefits")}:
        </span>{" "}
        {benefits}
      </p>
      <p>
        <span className="font-medium text-amber-700 dark:text-amber-400">
          {t("feedback.risks")}:
        </span>{" "}
        {risks}
      </p>
      <div className="mt-1 flex flex-col gap-2">{children}</div>
    </div>
  );
}

function LoadedRubric({
  rubric,
  unsaved,
  run,
  disabled,
  locked,
  onChange,
  onSaved,
  onClose,
}: {
  rubric: Rubric;
  unsaved: boolean;
  run: RubricRun | null;
  disabled: boolean;
  locked: boolean;
  onChange: (r: Rubric) => void;
  onSaved: (r: Rubric) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [error, setError] = useState<ErrorInfo>(null);
  const problems = rubricProblems(rubric);

  async function save() {
    setError(null);
    try {
      onSaved(
        await api.rubricSave({ ...rubric, name: rubric.name.trim() || t("rubric.untitled") }),
      );
    } catch (e) {
      setError(describeGradingError(t, e));
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {run && <RunNote run={run} />}
      {locked && (
        <Alert>
          <AlertDescription>{t("rubric.locked")}</AlertDescription>
        </Alert>
      )}
      {unsaved && !locked && (
        <Alert>
          <AlertDescription>{t("rubric.checkNotice")}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label={t("rubric.name")}
          placeholder={t("rubric.name")}
          value={rubric.name}
          disabled={disabled}
          onChange={(e) => onChange({ ...rubric, name: e.target.value })}
          className="max-w-sm"
        />
        <span className="text-muted-foreground text-sm">
          {t("rubric.summary", { count: rubric.criteria.length, max: rubricMax(rubric) })}
        </span>
        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            disabled={(disabled && !locked) || !unsaved}
            onClick={() => void save()}
          >
            <Save />
            {unsaved ? t("rubric.save") : t("rubric.saved")}
          </Button>
          <Button variant="ghost" disabled={disabled} onClick={onClose}>
            <X />
            {t("rubric.change")}
          </Button>
        </div>
      </div>
      <RubricEditor rubric={rubric} onChange={onChange} disabled={disabled} />
      {problems.length > 0 && (
        <ul className="list-disc pl-5 text-amber-700 text-sm dark:text-amber-400">
          {problems.map((p) => (
            <li key={p}>{t(p)}</li>
          ))}
        </ul>
      )}
      <ErrorAlert error={error} />
    </div>
  );
}
