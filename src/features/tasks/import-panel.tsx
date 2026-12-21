import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { FileUp, Save } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { describeGradingError } from "@/features/grading/job-status";
import { ErrorAlert } from "@/features/grading/rubric-section";
import { api, type SheetRows } from "@/lib/api";
import { preferences } from "@/lib/preferences";
import {
  applyImport,
  type ColumnMap,
  guessColumns,
  headings,
  planImport,
  readRows,
} from "./import";
import { useTasks } from "./store";
import { classFromStudents, type Task } from "./task";

type Field = keyof ColumnMap;
const FIELDS: { field: Field; required: boolean }[] = [
  { field: "name", required: true },
  { field: "nis", required: false },
  { field: "number", required: false },
  { field: "answer", required: true },
];

/** Import answers from Excel or CSV: pick the file and sheet, say which column is which. */
export function ImportPanel({ task, onDone }: { task: Task; onDone: () => void }) {
  const { t } = useTranslation();
  const { update } = useTasks();
  const [sheets, setSheets] = useState<SheetRows[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [sheetIndex, setSheetIndex] = useState(0);
  const [hasHeader, setHasHeader] = useState(true);
  const [map, setMap] = useState<ColumnMap | null>(null);
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const [done, setDone] = useState<number | null>(null);

  const rows = sheets?.[sheetIndex]?.rows ?? [];
  const heads = useMemo(() => headings(rows, hasHeader, t("import.column")), [rows, hasHeader, t]);
  const body = useMemo(() => (hasHeader ? rows.slice(1) : rows), [rows, hasHeader]);

  function choose(list: SheetRows[], index: number, header: boolean) {
    const r = list[index]?.rows ?? [];
    const h = headings(r, header, t("import.column"));
    setMap(guessColumns(h, header ? r.slice(1) : r, header ? preferences.importColumns() : {}));
  }

  async function pick() {
    setError(null);
    setDone(null);
    const path = await openDialog({
      multiple: false,
      filters: [{ name: t("import.fileTypes"), extensions: ["xlsx", "xls", "ods", "csv"] }],
    });
    if (typeof path !== "string") return;
    try {
      const list = await api.sheetRows(path);
      setSheets(list);
      setFileName(path.split(/[\\/]/).pop() ?? path);
      setSheetIndex(0);
      setHasHeader(true);
      choose(list, 0, true);
    } catch (e) {
      setError(describeGradingError(t, e));
    }
  }

  const plan = useMemo(
    () =>
      map && map.name >= 0 && map.answer >= 0
        ? planImport(readRows(body, map), task.students)
        : null,
    [map, body, task.students],
  );

  function apply() {
    if (!plan || !map) return;
    update(task.id, (x) => ({ ...x, students: applyImport(x.students, plan) }));
    if (hasHeader)
      preferences.setImportColumns({
        name: heads[map.name],
        nis: map.nis >= 0 ? heads[map.nis] : undefined,
        number: map.number >= 0 ? heads[map.number] : undefined,
        answer: heads[map.answer],
      });
    setDone(plan.added.length + plan.filled.length);
    setSheets(null);
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <p className="font-medium text-base">{t("import.title")}</p>
        <Button variant="outline" onClick={() => void pick()}>
          <FileUp />
          {sheets ? t("import.otherFile") : t("import.pick")}
        </Button>
        <Button variant="ghost" className="ml-auto" onClick={onDone}>
          {t("students.close")}
        </Button>
      </div>
      {!sheets && done === null && <p className="text-muted-foreground">{t("import.desc")}</p>}
      <ErrorAlert error={error} />
      {done !== null && <ImportDone task={task} count={done} />}

      {sheets && map && (
        <>
          <div className="flex flex-wrap items-center gap-4">
            <span className="text-muted-foreground">{fileName}</span>
            {sheets.length > 1 && (
              <label className="flex items-center gap-2">
                {t("import.sheet")}
                <select
                  className="h-9 rounded-md border bg-transparent px-2 dark:bg-input/30"
                  value={sheetIndex}
                  onChange={(e) => {
                    const i = Number(e.target.value);
                    setSheetIndex(i);
                    choose(sheets, i, hasHeader);
                  }}
                >
                  {sheets.map((s, i) => (
                    <option key={s.name} value={i}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                className="accent-primary"
                checked={hasHeader}
                onChange={(e) => {
                  setHasHeader(e.target.checked);
                  choose(sheets, sheetIndex, e.target.checked);
                }}
              />
              {t("import.hasHeader")}
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map(({ field, required }) => (
              <label key={field} className="flex flex-col gap-1">
                <span className="font-medium">
                  {t(`import.fields.${field}`)}{" "}
                  {!required && (
                    <span className="font-normal text-muted-foreground">
                      ({t("common.optional")})
                    </span>
                  )}
                </span>
                <select
                  className="h-9 rounded-md border bg-transparent px-2 dark:bg-input/30"
                  value={map[field]}
                  onChange={(e) => setMap({ ...map, [field]: Number(e.target.value) })}
                >
                  <option value={-1}>{required ? t("import.choose") : t("import.none")}</option>
                  {heads.map((h, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: headings can repeat
                    <option key={i} value={i}>
                      {h}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <Preview heads={heads} body={body} map={map} />

          {plan && (
            <div className="flex flex-col gap-1">
              <p>
                {t("import.summary", {
                  added: plan.added.length,
                  filled: plan.filled.length,
                })}
              </p>
              {plan.empty.length > 0 && (
                <Warn>{t("import.empty", { names: names(plan.empty) })}</Warn>
              )}
              {plan.duplicates.length > 0 && (
                <Warn>{t("import.duplicates", { names: plan.duplicates.join(", ") })}</Warn>
              )}
              {plan.tooLong.length > 0 && (
                <Warn>{t("import.tooLong", { names: names(plan.tooLong) })}</Warn>
              )}
              {plan.kept.length > 0 && <Warn>{t("import.kept", { names: names(plan.kept) })}</Warn>}
              {plan.noName.length > 0 && (
                <Warn>{t("import.noName", { count: plan.noName.length })}</Warn>
              )}
            </div>
          )}
          <Button
            className="self-start"
            disabled={!plan || plan.added.length + plan.filled.length === 0}
            onClick={apply}
          >
            {t("import.apply", { count: (plan?.added.length ?? 0) + (plan?.filled.length ?? 0) })}
          </Button>
        </>
      )}
    </div>
  );
}

function names(rows: { name: string }[]) {
  const list = rows.map((r) => r.name || "?");
  return list.length > 6 ? `${list.slice(0, 6).join(", ")}, …` : list.join(", ");
}

function Warn({ children }: { children: React.ReactNode }) {
  return <p className="text-amber-700 dark:text-amber-400">{children}</p>;
}

/** The first rows, with the chosen columns marked. */
function Preview({ heads, body, map }: { heads: string[]; body: string[][]; map: ColumnMap }) {
  const { t } = useTranslation();
  const role = (i: number) => (Object.keys(map) as Field[]).find((f) => map[f] === i && i >= 0);
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-xs">
        <thead className="bg-muted">
          <tr>
            {heads.map((h, i) => {
              const r = role(i);
              return (
                // biome-ignore lint/suspicious/noArrayIndexKey: columns never reorder
                <th key={i} className="px-2 py-1 text-left font-medium">
                  {h}
                  {r && <span className="block text-primary">{t(`import.fields.${r}`)}</span>}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {body.slice(0, 4).map((row, ri) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: preview rows never reorder
            <tr key={ri} className="border-t align-top">
              {heads.map((_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: columns never reorder
                <td key={i} className={role(i) ? "px-2 py-1" : "px-2 py-1 text-muted-foreground"}>
                  <span className="line-clamp-3">{row[i] ?? ""}</span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {body.length > 4 && (
        <p className="border-t px-2 py-1 text-muted-foreground text-xs">
          {t("import.moreRows", { count: body.length - 4 })}
        </p>
      )}
    </div>
  );
}

/** After an import: offer to keep the names as a class list for the next task. */
function ImportDone({ task, count }: { task: Task; count: number }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-green-700 dark:text-green-400">{t("import.done", { count })}</p>
      <SaveClassForm task={task} />
    </div>
  );
}

/** Saves the task's student names (not their answers) as a class list. */
export function SaveClassForm({ task }: { task: Task }) {
  const { t } = useTranslation();
  const { saveClass } = useTasks();
  const [name, setName] = useState("");
  const [saved, setSaved] = useState(false);
  if (saved) return <p className="text-muted-foreground">{t("classes.saved", { name })}</p>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input
        aria-label={t("classes.name")}
        placeholder={t("classes.namePlaceholder")}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="w-48"
      />
      <Button
        variant="outline"
        disabled={!name.trim() || task.students.length === 0}
        onClick={() =>
          void saveClass(classFromStudents(name.trim(), task.students)).then(() => setSaved(true))
        }
      >
        <Save />
        {t("classes.saveAs")}
      </Button>
      <span className="text-muted-foreground text-xs">{t("classes.saveNote")}</span>
    </div>
  );
}
