import { Pencil, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { newId } from "@/features/grading/rubric";
import { confirmAction } from "@/lib/tauri";
import { useTasks } from "./store";
import type { ClassList } from "./task";

/** Saved class lists: names and NIS only, to start the next task from. */
export function ClassLists() {
  const { t } = useTranslation();
  const { classes, removeClass } = useTasks();
  const [editing, setEditing] = useState<string | null>(null);

  async function del(c: ClassList) {
    if (!(await confirmAction(t("classes.deleteConfirm", { name: c.name })))) return;
    await removeClass(c.id);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("classes.title")}</CardTitle>
        <CardDescription>{t("classes.desc")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {classes.length === 0 && <p className="text-muted-foreground">{t("classes.empty")}</p>}
        {classes.map((c) =>
          editing === c.id ? (
            <ClassEditor key={c.id} list={c} onDone={() => setEditing(null)} />
          ) : (
            <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
              <span className="font-medium">{c.name}</span>
              <span className="text-muted-foreground">
                {t("classes.count", { count: c.students.length })}
              </span>
              <div className="ml-auto flex gap-1">
                <Button variant="ghost" size="sm" onClick={() => setEditing(c.id)}>
                  <Pencil />
                  {t("classes.edit")}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => void del(c)}>
                  <Trash2 />
                  {t("classes.delete")}
                </Button>
              </div>
            </div>
          ),
        )}
      </CardContent>
    </Card>
  );
}

function ClassEditor({ list, onDone }: { list: ClassList; onDone: () => void }) {
  const { t } = useTranslation();
  const { saveClass } = useTasks();
  const [draft, setDraft] = useState(list);
  const setStudent = (id: string, patch: Partial<ClassList["students"][number]>) =>
    setDraft({
      ...draft,
      students: draft.students.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });

  return (
    <div className="flex flex-col gap-2 rounded-md border p-3">
      <Input
        aria-label={t("classes.name")}
        value={draft.name}
        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
        className="w-48 font-medium"
      />
      <div className="flex max-h-80 flex-col gap-1 overflow-y-auto">
        {draft.students.map((s, i) => (
          <div key={s.id} className="flex items-center gap-2">
            <span className="w-6 text-right text-muted-foreground">{i + 1}</span>
            <Input
              aria-label={t("students.name")}
              value={s.name}
              onChange={(e) => setStudent(s.id, { name: e.target.value })}
              className="h-8"
            />
            <Input
              aria-label={t("students.nis")}
              placeholder={t("students.nis")}
              value={s.nis}
              onChange={(e) => setStudent(s.id, { nis: e.target.value })}
              className="h-8 w-36"
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label={t("students.delete", { name: s.name })}
              onClick={() =>
                setDraft({ ...draft, students: draft.students.filter((x) => x.id !== s.id) })
              }
            >
              <X />
            </Button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            setDraft({
              ...draft,
              students: [...draft.students, { id: newId(), name: "", nis: "", number: "" }],
            })
          }
        >
          <Plus />
          {t("classes.addStudent")}
        </Button>
        <Button
          size="sm"
          disabled={!draft.name.trim()}
          onClick={() =>
            void saveClass({
              ...draft,
              name: draft.name.trim(),
              students: draft.students.filter((s) => s.name.trim()),
            }).then(onDone)
          }
        >
          {t("classes.save")}
        </Button>
        <Button variant="ghost" size="sm" onClick={onDone}>
          {t("common.cancel")}
        </Button>
      </div>
    </div>
  );
}
