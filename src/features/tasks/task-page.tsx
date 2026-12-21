import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EngineNeeded } from "@/features/grading/grading-page";
import { rubricProblems } from "@/features/grading/rubric";
import { useAppState } from "@/lib/app-state";
import { cn } from "@/lib/utils";
import { useTasks } from "./store";
import { StudentReview } from "./student-review";
import { StudentsView } from "./students-view";
import type { Task } from "./task";
import { TaskSetup } from "./task-setup";

type Tab = "setup" | "students";

export function TaskPage({ task, onGoToModels }: { task: Task; onGoToModels: () => void }) {
  const { t } = useTranslation();
  const { update, open } = useTasks();
  const { engine } = useAppState();
  const ready = task.rubric !== null && rubricProblems(task.rubric).length === 0;
  const [tab, setTab] = useState<Tab>(ready ? "students" : "setup");
  const [review, setReview] = useState<{ id: string; order: string[] } | null>(null);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Button variant="ghost" className="self-start" onClick={() => open(null)}>
          <ArrowLeft />
          {t("tasks.all")}
        </Button>
        <Input
          aria-label={t("tasks.name")}
          placeholder={t("tasks.namePlaceholder")}
          value={task.name}
          onChange={(e) => update(task.id, (x) => ({ ...x, name: e.target.value }))}
          className="h-11 font-semibold text-xl md:text-xl"
        />
        <div className="flex gap-1 border-b" role="tablist">
          {(["setup", "students"] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => {
                setTab(k);
                setReview(null);
              }}
              className={cn(
                "-mb-px border-b-2 px-4 py-2 text-sm transition-colors",
                tab === k
                  ? "border-primary font-medium"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`tasks.tabs.${k}`, { count: task.students.length })}
            </button>
          ))}
        </div>
      </div>

      {engine?.state !== "ready" && <EngineNeeded onGoToModels={onGoToModels} />}

      {tab === "setup" ? (
        <>
          <TaskSetup task={task} />
          <Button className="self-start" disabled={!ready} onClick={() => setTab("students")}>
            {t("tasks.toStudents")}
          </Button>
        </>
      ) : review ? (
        <StudentReview
          task={task}
          studentId={review.id}
          order={review.order}
          onOpen={(id) => setReview({ ...review, id })}
          onBack={() => setReview(null)}
        />
      ) : (
        <StudentsView task={task} onOpen={(id, order) => setReview({ id, order })} />
      )}
    </div>
  );
}
