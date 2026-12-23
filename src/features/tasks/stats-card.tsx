import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { BarChart3, Download, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { describeGradingError } from "@/features/grading/job-status";
import { api } from "@/lib/api";
import { confirmAction, getAppInfo } from "@/lib/tauri";
import { clearStats, loadStats, statsSheets, summarize } from "./stats";
import { useTasks } from "./store";

/** How often the teacher kept the AI's grades, and a way to send the numbers. */
export function StatsCard() {
  const { t } = useTranslation();
  // Re-read whenever the tasks change: the store records stats as it saves.
  const { tasks } = useTasks();
  const [cleared, setCleared] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-read on these changes
  const all = useMemo(() => Object.values(loadStats()), [tasks, cleared]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const sum = summarize(all);
  const pct = (n: number) => `${Math.round((n / sum.reviewed) * 100)}%`;

  async function exportStats() {
    setError(null);
    setNotice(null);
    const path = await saveDialog({
      defaultPath: `qoreksian-statistik-${new Date().toISOString().slice(0, 10)}.xlsx`,
      filters: [{ name: "Excel", extensions: ["xlsx"] }],
    });
    if (!path) return;
    try {
      const info = await getAppInfo();
      const version = info ? `${info.version} (${info.os} ${info.arch})` : "";
      await api.exportXlsx(path, statsSheets(t, all, version));
      setNotice(t("stats.exported", { path }));
    } catch (e) {
      setError(describeGradingError(t, e));
    }
  }

  async function clear() {
    if (!(await confirmAction(t("stats.clearConfirm")))) return;
    clearStats();
    setCleared((n) => n + 1);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BarChart3 className="size-5" aria-hidden />
          {t("stats.title")}
        </CardTitle>
        <CardDescription>{t("stats.desc")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {sum.reviewed === 0 ? (
          <p className="text-muted-foreground">{t("stats.empty")}</p>
        ) : (
          <p>
            {t("stats.summary", {
              tasks: sum.tasks,
              reviewed: sum.reviewed,
              same: pct(sum.same),
              near: pct(sum.near),
            })}
          </p>
        )}
        <p className="text-muted-foreground">{t("stats.privacy")}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={all.length === 0} onClick={() => void exportStats()}>
            <Download />
            {t("stats.export")}
          </Button>
          <Button variant="ghost" disabled={all.length === 0} onClick={() => void clear()}>
            <Trash2 />
            {t("stats.clear")}
          </Button>
        </div>
        {notice && (
          <Alert>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error.message}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
