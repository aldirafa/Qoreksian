import {
  ClipboardCheck,
  Gauge,
  GraduationCap,
  Home,
  ListChecks,
  Sparkles,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LanguageSelect } from "@/components/language-select";
import { ThemeToggle } from "@/components/theme-toggle";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { BenchmarkPage } from "@/features/benchmark/benchmark-page";
import { GradingPage } from "@/features/grading/grading-page";
import { RubricsPage } from "@/features/grading/rubrics-page";
import { HomePage } from "@/features/home/home-page";
import { ModelsPage } from "@/features/models/models-page";
import { Onboarding } from "@/features/onboarding/onboarding";
import { CleanupNotice } from "@/features/tasks/cleanup-notice";
import { useQueue } from "@/features/tasks/queue";
import { TasksPage } from "@/features/tasks/tasks-page";
import { checkForUpdate } from "@/features/update/update";
import { UpdateBanner } from "@/features/update/update-banner";
import { preferences } from "@/lib/preferences";
import { inDesktop } from "@/lib/tauri";
import { cn } from "@/lib/utils";

export type Page = "home" | "grading" | "tasks" | "rubrics" | "models" | "benchmark";

const NAV: { page: Page; icon: typeof Home }[] = [
  { page: "home", icon: Home },
  { page: "grading", icon: ClipboardCheck },
  { page: "tasks", icon: Users },
  { page: "rubrics", icon: ListChecks },
  { page: "models", icon: Sparkles },
  { page: "benchmark", icon: Gauge },
];

export default function App() {
  const { t } = useTranslation();
  const [page, setPage] = useState<Page>("home");
  const desktop = inDesktop();
  const { running } = useQueue();
  const [guide, setGuide] = useState(() => desktop && !preferences.onboarded());

  useEffect(() => {
    if (desktop && !import.meta.env.DEV) void checkForUpdate(false);
  }, [desktop]);

  return (
    <div className="flex h-dvh flex-col">
      {guide && (
        <Onboarding
          onClose={(go) => {
            setGuide(false);
            if (go) setPage(go);
          }}
        />
      )}
      <header className="flex items-center justify-between gap-4 border-b px-6 py-3">
        <div className="flex items-center gap-2">
          <GraduationCap className="size-6" aria-hidden />
          <h1 className="font-semibold text-lg">{t("app.name")}</h1>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSelect />
          <ThemeToggle />
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <nav aria-label="Main" className="flex w-52 shrink-0 flex-col gap-1 border-r p-3">
          {NAV.map(({ page: p, icon: Icon }) => (
            <button
              key={p}
              type="button"
              aria-current={page === p ? "page" : undefined}
              onClick={() => setPage(p)}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-accent",
                page === p && "bg-accent font-medium",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {t(`nav.${p}`)}
              {p === "tasks" && running && (
                <span
                  className="ml-auto size-2 animate-pulse rounded-full bg-primary"
                  role="img"
                  aria-label={t("tasks.running")}
                />
              )}
            </button>
          ))}
        </nav>

        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-6">
            {desktop && <UpdateBanner />}
            {desktop && <CleanupNotice />}
            {page !== "home" && !desktop ? (
              <Alert>
                <AlertDescription>{t("common.desktopOnly")}</AlertDescription>
              </Alert>
            ) : page === "home" ? (
              <HomePage
                onGoToModels={() => setPage("models")}
                onGoToGrading={() => setPage("grading")}
                onGoToTasks={() => setPage("tasks")}
                onShowGuide={() => setGuide(true)}
              />
            ) : page === "grading" ? (
              <GradingPage onGoToModels={() => setPage("models")} />
            ) : page === "tasks" ? (
              <TasksPage onGoToModels={() => setPage("models")} />
            ) : page === "rubrics" ? (
              <RubricsPage onUse={() => setPage("grading")} />
            ) : page === "models" ? (
              <ModelsPage />
            ) : (
              <BenchmarkPage onGoToModels={() => setPage("models")} />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
