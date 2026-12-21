import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTasks } from "./store";
import { newStudent, sameName, type Task } from "./task";

/**
 * Pasting answers one at a time. A name already in the task (from a class list) gets
 * the answer; a new name adds a student.
 */
export function AddAnswer({ task, onDone }: { task: Task; onDone: () => void }) {
  const { t } = useTranslation();
  const { update } = useTasks();
  const [name, setName] = useState("");
  const [nis, setNis] = useState("");
  const [answer, setAnswer] = useState("");
  const [added, setAdded] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const waiting = task.students.filter((s) => !s.answer.trim());
  const match = task.students.find((s) => sameName(s.name, name));
  const replaces = match?.answer.trim() ? match : null;

  function add() {
    update(task.id, (x) => {
      const existing = x.students.find((s) => sameName(s.name, name));
      if (existing)
        return {
          ...x,
          students: x.students.map((s) =>
            s.id === existing.id
              ? { ...s, answer, nis: s.nis || nis.trim(), result: null, checked: false }
              : s,
          ),
        };
      return {
        ...x,
        students: [...x.students, newStudent({ name: name.trim(), nis: nis.trim(), answer })],
      };
    });
    setAdded(name.trim());
    setName("");
    setNis("");
    setAnswer("");
    nameRef.current?.focus();
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <p className="font-medium text-base">{t("students.addTitle")}</p>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1">
          <span className="font-medium">{t("students.name")}</span>
          <Input
            ref={nameRef}
            list="task-waiting-students"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-64"
          />
          <datalist id="task-waiting-students">
            {waiting.map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>
        </label>
        {!match && (
          <label className="flex flex-col gap-1">
            <span className="font-medium">
              {t("students.nis")}{" "}
              <span className="font-normal text-muted-foreground">({t("common.optional")})</span>
            </span>
            <Input value={nis} onChange={(e) => setNis(e.target.value)} className="w-40" />
          </label>
        )}
      </div>
      <label className="flex flex-col gap-1">
        <span className="font-medium">{t("answer.label")}</span>
        <Textarea
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder={t("answer.placeholder")}
          className="min-h-40"
        />
      </label>
      {replaces && (
        <p className="text-amber-700 dark:text-amber-400">
          {t("students.replaceAnswer", { name: replaces.name })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!name.trim() || !answer.trim()} onClick={add}>
          <Plus />
          {t("students.addNext")}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t("students.close")}
        </Button>
        {added && (
          <span className="text-muted-foreground">{t("students.added", { name: added })}</span>
        )}
      </div>
    </div>
  );
}
