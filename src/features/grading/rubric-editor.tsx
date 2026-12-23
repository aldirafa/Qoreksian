import { Plus, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  emptyCriterion,
  emptyLevel,
  type Rubric,
  type RubricCriterion,
  type RubricLevel,
} from "./rubric";

/** Edit every part of a rubric: criteria, their levels and the scores for each level. */
export function RubricEditor({
  rubric,
  onChange,
  disabled,
}: {
  rubric: Rubric;
  onChange: (r: Rubric) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const setCriterion = (id: string, patch: Partial<RubricCriterion>) =>
    onChange({
      ...rubric,
      criteria: rubric.criteria.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });

  return (
    <fieldset className="flex flex-col gap-4" disabled={disabled}>
      {rubric.criteria.map((c, i) => (
        <CriterionEditor
          key={c.id}
          index={i}
          criterion={c}
          onChange={(patch) => setCriterion(c.id, patch)}
          onRemove={() =>
            onChange({ ...rubric, criteria: rubric.criteria.filter((x) => x.id !== c.id) })
          }
        />
      ))}
      <Button
        variant="outline"
        className="self-start"
        onClick={() => onChange({ ...rubric, criteria: [...rubric.criteria, emptyCriterion()] })}
      >
        <Plus />
        {t("rubric.addCriterion")}
      </Button>
    </fieldset>
  );
}

function CriterionEditor({
  index,
  criterion: c,
  onChange,
  onRemove,
}: {
  index: number;
  criterion: RubricCriterion;
  onChange: (patch: Partial<RubricCriterion>) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const setLevel = (id: string, patch: Partial<RubricLevel>) =>
    onChange({ levels: c.levels.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const lowest = c.levels.length ? Math.min(...c.levels.map((l) => l.minScore)) : 1;

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-start gap-2">
        <span className="mt-2 font-medium text-muted-foreground text-sm">{index + 1}.</span>
        <div className="flex flex-1 flex-col gap-2">
          <Input
            aria-label={t("rubric.criterionName")}
            placeholder={t("rubric.criterionName")}
            value={c.name}
            onChange={(e) => onChange({ name: e.target.value })}
            className="font-medium"
          />
          <Input
            aria-label={t("rubric.criterionDesc")}
            placeholder={t("rubric.criterionDesc")}
            value={c.description}
            onChange={(e) => onChange({ description: e.target.value })}
          />
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("rubric.removeCriterion")}
          title={t("rubric.removeCriterion")}
          onClick={onRemove}
        >
          <Trash2 />
        </Button>
      </div>

      {c.levels.length > 0 ? (
        <div className="flex flex-col gap-2 pl-6">
          <div className="grid grid-cols-[8rem_1fr_9rem_2.25rem] gap-2 text-muted-foreground text-xs">
            <span>{t("rubric.levelName")}</span>
            <span>{t("rubric.levelDesc")}</span>
            <span>{t("rubric.levelScore")}</span>
            <span />
          </div>
          {c.levels.map((l) => (
            <div key={l.id} className="grid grid-cols-[8rem_1fr_9rem_2.25rem] items-start gap-2">
              <Input
                aria-label={t("rubric.levelName")}
                value={l.label}
                onChange={(e) => setLevel(l.id, { label: e.target.value })}
              />
              <Textarea
                aria-label={t("rubric.levelDesc")}
                value={l.description}
                rows={1}
                className="min-h-9"
                onChange={(e) => setLevel(l.id, { description: e.target.value })}
              />
              <div className="flex items-center gap-1">
                <ScoreInput
                  label={t("rubric.minScore")}
                  value={l.minScore}
                  onChange={(v) =>
                    setLevel(l.id, { minScore: v, maxScore: Math.max(v, l.maxScore) })
                  }
                />
                <span className="text-muted-foreground">–</span>
                <ScoreInput
                  label={t("rubric.maxScore")}
                  value={l.maxScore}
                  onChange={(v) => setLevel(l.id, { maxScore: v })}
                />
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label={t("rubric.removeLevel")}
                title={t("rubric.removeLevel")}
                onClick={() => onChange({ levels: c.levels.filter((x) => x.id !== l.id) })}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => onChange({ levels: [...c.levels, emptyLevel(Math.max(0, lowest - 1))] })}
          >
            <Plus />
            {t("rubric.addLevel")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 pl-6 text-sm">
          <span>{t("rubric.maxOnly")}</span>
          <ScoreInput
            label={t("rubric.maxScore")}
            value={c.maxScore}
            onChange={(v) => onChange({ maxScore: v })}
          />
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onChange({ levels: [4, 3, 2, 1].map(emptyLevel) })}
          >
            <Plus />
            {t("rubric.useLevels")}
          </Button>
        </div>
      )}

      <div className="flex flex-col gap-1 pl-6">
        <label htmlFor={`notes-${c.id}`} className="font-medium text-sm">
          {t("calibration.notes")}
        </label>
        <Textarea
          id={`notes-${c.id}`}
          rows={2}
          placeholder={t("calibration.notesPlaceholder")}
          value={c.notes ?? ""}
          onChange={(e) => onChange({ notes: e.target.value })}
        />
        <p className="text-muted-foreground text-xs">{t("calibration.notesHint")}</p>
      </div>
    </div>
  );
}

function ScoreInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <Input
      type="number"
      inputMode="decimal"
      aria-label={label}
      title={label}
      className="w-16 px-2"
      value={Number.isFinite(value) ? value : ""}
      onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
    />
  );
}
