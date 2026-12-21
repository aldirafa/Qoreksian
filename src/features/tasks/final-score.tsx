import { Calculator } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formulaText } from "./export";
import { useTasks } from "./store";
import {
  DEFAULT_FORMULA,
  type FinalScoreFormula,
  formulaChanges,
  type Rounding,
  type Task,
} from "./task";

const ROUNDINGS: Rounding[] = ["round", "floor", "ceil"];

/**
 * Fills final scores with a formula the teacher picks, after showing what would change.
 * Scores the teacher typed are kept unless they ask to overwrite them.
 */
export function FinalScorePanel({ task, onDone }: { task: Task; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const { update } = useTasks();
  const [f, setF] = useState<FinalScoreFormula>(task.formula ?? DEFAULT_FORMULA);
  const [overwrite, setOverwrite] = useState(false);
  const changes = formulaChanges(task, f, overwrite, i18n.language);
  const manual = task.students.filter((s) => s.finalScoreManual && s.finalScore.trim()).length;
  const valid = f.scale > 0 && Number.isFinite(f.scale);

  function apply() {
    const after = new Map(changes.map((c) => [c.student.id, c.after]));
    update(task.id, (x) => ({
      ...x,
      formula: f,
      students: x.students.map((s) =>
        after.has(s.id) ? { ...s, finalScore: after.get(s.id) ?? "", finalScoreManual: false } : s,
      ),
    }));
    onDone();
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4 text-sm">
      <p className="font-medium text-base">{t("finalScore.title")}</p>
      <p className="text-muted-foreground">{t("finalScore.desc")}</p>
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1">
          <span className="font-medium">{t("finalScore.scale")}</span>
          <Input
            type="number"
            min={1}
            className="w-24"
            value={f.scale}
            onChange={(e) => setF({ ...f, scale: Number(e.target.value) })}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">{t("finalScore.roundingLabel")}</span>
          <select
            className="h-9 rounded-md border bg-transparent px-2 dark:bg-input/30"
            value={f.rounding}
            onChange={(e) => setF({ ...f, rounding: e.target.value as Rounding })}
          >
            {ROUNDINGS.map((r) => (
              <option key={r} value={r}>
                {t(`finalScore.rounding.${r}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">{t("finalScore.decimalsLabel")}</span>
          <select
            className="h-9 rounded-md border bg-transparent px-2 dark:bg-input/30"
            value={f.decimals}
            onChange={(e) => setF({ ...f, decimals: Number(e.target.value) })}
          >
            {[0, 1, 2].map((d) => (
              <option key={d} value={d}>
                {t("finalScore.decimals", { count: d })}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-muted-foreground">{formulaText(t, f)}</p>
      {manual > 0 && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="accent-primary"
            checked={overwrite}
            onChange={(e) => setOverwrite(e.target.checked)}
          />
          {t("finalScore.overwrite", { count: manual })}
        </label>
      )}
      {changes.length === 0 ? (
        <p className="text-muted-foreground">{t("finalScore.nothing")}</p>
      ) : (
        <div className="max-h-64 overflow-y-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted">
              <tr>
                <th className="px-2 py-1 text-left font-medium">{t("students.name")}</th>
                <th className="px-2 py-1 text-right font-medium">{t("finalScore.before")}</th>
                <th className="px-2 py-1 text-right font-medium">{t("finalScore.after")}</th>
              </tr>
            </thead>
            <tbody>
              {changes.map((c) => (
                <tr key={c.student.id} className="border-t">
                  <td className="px-2 py-1">{c.student.name}</td>
                  <td className="px-2 py-1 text-right text-muted-foreground">{c.before || "–"}</td>
                  <td className="px-2 py-1 text-right font-medium">{c.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex gap-2">
        <Button disabled={!valid || changes.length === 0} onClick={apply}>
          <Calculator />
          {t("finalScore.apply", { count: changes.length })}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          {t("common.cancel")}
        </Button>
      </div>
    </div>
  );
}
