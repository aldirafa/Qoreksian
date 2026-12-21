import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { FileSpreadsheet, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { safeFileName } from "@/features/grading/result-view";
import { api } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { preferences } from "@/lib/preferences";
import { taskSheets } from "./export";
import { useTasks } from "./store";
import { type Task, tasksToClean } from "./task";

/**
 * When the teacher chose to delete old tasks automatically: lists the ones due when the
 * app opens, so they can save a recap first or keep them this time.
 */
export function CleanupNotice() {
  const { t, i18n } = useTranslation();
  const { tasks, remove } = useTasks();
  const { models } = useAppState();
  const [due, setDue] = useState<Task[] | null>(null);
  const [saved, setSaved] = useState<string[]>([]);

  // Decided once, when the tasks have loaded: opening a task later does not change it.
  useEffect(() => {
    if (!tasks || due) return;
    const setting = preferences.taskCleanup();
    setDue(setting === "manual" ? [] : tasksToClean(tasks, Number(setting)));
  }, [tasks, due]);

  if (!due?.length) return null;

  async function saveRecap(task: Task) {
    const path = await saveDialog({
      defaultPath: `${safeFileName(task.name || t("tasks.untitled"))}.xlsx`,
      filters: [{ name: "Excel", extensions: ["xlsx"] }],
    });
    if (!path) return;
    const names = new Map(models.map((m) => [m.spec.id, m.spec.displayName]));
    await api.exportXlsx(path, taskSheets(t, task, names));
    setSaved((s) => [...s, task.id]);
  }

  async function deleteAll() {
    for (const task of due ?? []) await remove(task.id);
    setDue([]);
  }

  return (
    <Card className="ring-2 ring-amber-500/40">
      <CardHeader>
        <CardTitle>{t("cleanup.dueTitle", { count: due.length })}</CardTitle>
        <CardDescription>
          {t("cleanup.dueDesc", { days: preferences.taskCleanup() })}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <ul className="flex flex-col gap-1">
          {due.map((task) => (
            <li key={task.id} className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{task.name || t("tasks.untitled")}</span>
              <span className="text-muted-foreground">
                {t("cleanup.lastOpened", {
                  date: new Date(task.openedAt).toLocaleDateString(i18n.language, {
                    dateStyle: "medium",
                  }),
                })}
              </span>
              <Button variant="outline" size="sm" onClick={() => void saveRecap(task)}>
                <FileSpreadsheet />
                {saved.includes(task.id) ? t("cleanup.savedRecap") : t("cleanup.saveFirst")}
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Button variant="destructive" onClick={() => void deleteAll()}>
            <Trash2 />
            {t("cleanup.deleteNow", { count: due.length })}
          </Button>
          <Button variant="ghost" onClick={() => setDue([])}>
            {t("cleanup.keep")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
