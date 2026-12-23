import { FolderOpen, Loader2, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useGrading } from "@/features/grading/session";
import { preferences, type TaskCleanup } from "@/lib/preferences";
import { confirmAction } from "@/lib/tauri";
import { ClassLists } from "./class-lists";
import { useQueue } from "./queue";
import { StatsCard } from "./stats-card";
import { useTasks } from "./store";
import { studentStatus, type Task } from "./task";
import { TaskPage } from "./task-page";

const CLEANUP: TaskCleanup[] = ["manual", "30", "90", "180"];

/** Class tasks: grade a whole class against one question and rubric. */
export function TasksPage({ onGoToModels }: { onGoToModels: () => void }) {
  const { t } = useTranslation();
  const { tasks, openId, open, create } = useTasks();
  const { settings } = useGrading();
  const current = tasks?.find((x) => x.id === openId);
  const [fromGrading, setFromGrading] = useState(true);

  if (current) return <TaskPage task={current} onGoToModels={onGoToModels} />;

  const hasSetup = settings.mode === "rubric" && settings.rubric !== null;

  function newOne() {
    const init: Partial<Task> =
      hasSetup && fromGrading
        ? {
            name: settings.rubric?.name ?? "",
            question: settings.question,
            essayLanguage: settings.essayLanguage,
            feedbackLanguage: settings.feedbackLanguage,
            rubric: settings.rubric,
            rubricUnsaved: settings.rubricUnsaved,
            style: settings.style,
            address: settings.address,
            customAddress: settings.customAddress,
            keywords: settings.keywords,
            consistency: settings.consistency,
          }
        : {};
    open(create(init).id);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-semibold text-2xl">{t("tasks.title")}</h2>
        <p className="text-muted-foreground">{t("tasks.desc")}</p>
      </div>

      <div className="flex flex-col gap-2">
        <Button className="self-start" size="lg" onClick={newOne}>
          <Plus />
          {t("tasks.new")}
        </Button>
        {hasSetup && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-primary"
              checked={fromGrading}
              onChange={(e) => setFromGrading(e.target.checked)}
            />
            {t("tasks.fromGrading", { name: settings.rubric?.name || t("rubric.untitled") })}
          </label>
        )}
      </div>

      {tasks === null ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      ) : tasks.length === 0 ? (
        <p className="text-muted-foreground">{t("tasks.empty")}</p>
      ) : (
        tasks.map((task) => <TaskCard key={task.id} task={task} />)
      )}

      <ClassLists />
      <StatsCard />
      <CleanupSetting />
    </div>
  );
}

function TaskCard({ task }: { task: Task }) {
  const { t, i18n } = useTranslation();
  const { open, remove } = useTasks();
  const { running } = useQueue();
  const statuses = task.students.map((s) => studentStatus(task, s));
  const graded = statuses.filter(
    (s) => s === "done" || s === "checked" || s === "needsCheck",
  ).length;
  const needsCheck = statuses.filter((s) => s === "needsCheck").length;
  const isRunning = running?.taskId === task.id;
  const date = new Date(task.savedAt ?? task.createdAt).toLocaleDateString(i18n.language, {
    dateStyle: "medium",
  });

  async function del() {
    if (
      !(await confirmAction(t("tasks.deleteConfirm", { name: task.name || t("tasks.untitled") })))
    )
      return;
    await remove(task.id);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {task.name || t("tasks.untitled")}
          {isRunning && <Badge>{t("tasks.running")}</Badge>}
          {!isRunning && (task.queue?.length ?? 0) > 0 && (
            <Badge variant="warning">{t("tasks.paused")}</Badge>
          )}
        </CardTitle>
        <CardDescription>
          {t("tasks.summary", { count: task.students.length, graded })}
          {needsCheck > 0 && ` · ${t("tasks.needsCheck", { count: needsCheck })}`}
          {` · ${t("tasks.changed", { date })}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {task.question && <p className="line-clamp-2 text-sm">{task.question}</p>}
        <div className="flex gap-2">
          <Button onClick={() => open(task.id)}>
            <FolderOpen />
            {t("tasks.open")}
          </Button>
          <Button variant="ghost" disabled={isRunning} onClick={() => void del()}>
            <Trash2 />
            {t("tasks.delete")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function CleanupSetting() {
  const { t } = useTranslation();
  const [value, setValue] = useState(preferences.taskCleanup());
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("cleanup.title")}</CardTitle>
        <CardDescription>{t("cleanup.desc")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        {CLEANUP.map((c) => (
          <label key={c} className="flex items-center gap-2">
            <input
              type="radio"
              name="task-cleanup"
              className="accent-primary"
              checked={value === c}
              onChange={() => {
                setValue(c);
                preferences.setTaskCleanup(c);
              }}
            />
            {c === "manual" ? t("cleanup.manual") : t("cleanup.after", { days: c })}
          </label>
        ))}
        <p className="text-muted-foreground">{t("cleanup.note")}</p>
      </CardContent>
    </Card>
  );
}
