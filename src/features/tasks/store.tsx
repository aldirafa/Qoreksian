/**
 * Class tasks and class lists, loaded once and kept here above the pages, so grading
 * can go on in the background while the teacher looks at another page. Changes are
 * saved to the laptop shortly after they are made.
 */
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api } from "@/lib/api";
import { inDesktop } from "@/lib/tauri";
import { recordStats } from "./stats";
import { type ClassList, newTask, type Student, type Task, withDefaults } from "./task";

type Tasks = {
  /** Null until loaded. Most recently changed first. */
  tasks: Task[] | null;
  classes: ClassList[];
  /** The task the Tasks page shows, if any. */
  openId: string | null;
  open: (id: string | null) => void;
  /** The latest copy, for work that runs across renders (the grading queue). */
  get: (id: string) => Task | undefined;
  create: (init?: Partial<Task>) => Task;
  update: (id: string, change: (t: Task) => Task) => void;
  updateStudent: (taskId: string, studentId: string, change: (s: Student) => Student) => void;
  remove: (id: string) => Promise<void>;
  saveClass: (c: ClassList) => Promise<void>;
  removeClass: (id: string) => Promise<void>;
  /** Writes pending changes now. */
  flush: () => Promise<void>;
};

const Ctx = createContext<Tasks | null>(null);

const SAVE_DELAY_MS = 400;

const byChange = (a: Task, b: Task) => (b.savedAt ?? b.createdAt) - (a.savedAt ?? a.createdAt);

export function TasksProvider({ children }: { children: ReactNode }) {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [classes, setClasses] = useState<ClassList[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  // The latest tasks, updated synchronously so a queue never works on an old copy.
  const ref = useRef<Task[]>([]);
  const dirty = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!inDesktop()) {
      setTasks([]);
      return;
    }
    void api.tasksList<Task>().then((saved) => {
      const list = saved.map(withDefaults);
      ref.current = list.sort(byChange);
      setTasks(ref.current);
      // Tasks graded before statistics existed, or changed on another app version.
      for (const t of list) recordStats(t);
    });
    void api.classesList<ClassList>().then(setClasses);
  }, []);

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const ids = [...dirty.current];
    dirty.current.clear();
    await Promise.all(
      ids.map((id) => {
        const t = ref.current.find((x) => x.id === id);
        if (t) recordStats(t);
        return t ? api.taskSave(t) : Promise.resolve();
      }),
    );
  }, []);

  const commit = useCallback(
    (next: Task[], changed: string) => {
      ref.current = next;
      setTasks(next);
      dirty.current.add(changed);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );

  const get = useCallback((id: string) => ref.current.find((t) => t.id === id), []);

  const create = useCallback(
    (init?: Partial<Task>) => {
      const t = newTask(init);
      commit([t, ...ref.current], t.id);
      return t;
    },
    [commit],
  );

  const update = useCallback(
    (id: string, change: (t: Task) => Task) => {
      const old = ref.current.find((t) => t.id === id);
      if (!old) return;
      const t = { ...change(old), savedAt: Date.now() };
      commit([t, ...ref.current.filter((x) => x.id !== id)], id);
    },
    [commit],
  );

  const updateStudent = useCallback(
    (taskId: string, studentId: string, change: (s: Student) => Student) =>
      update(taskId, (t) => ({
        ...t,
        students: t.students.map((s) => (s.id === studentId ? change(s) : s)),
      })),
    [update],
  );

  const open = useCallback(
    (id: string | null) => {
      setOpenId(id);
      if (!id) return;
      update(id, (t) => ({ ...t, openedAt: Date.now() }));
      // Photos of answers that were deleted or replaced are not needed any more.
      const task = ref.current.find((t) => t.id === id);
      if (task && inDesktop())
        void api
          .pagesPrune(
            id,
            task.students.flatMap((s) => s.pages?.map((p) => p.id) ?? []),
          )
          .catch(() => 0);
    },
    [update],
  );

  const remove = useCallback(async (id: string) => {
    dirty.current.delete(id);
    await api.taskDelete(id);
    ref.current = ref.current.filter((t) => t.id !== id);
    setTasks(ref.current);
    setOpenId((o) => (o === id ? null : o));
  }, []);

  const saveClass = useCallback(async (c: ClassList) => {
    const saved = await api.classSave(c);
    setClasses((list) => [saved, ...list.filter((x) => x.id !== c.id)]);
  }, []);

  const removeClass = useCallback(async (id: string) => {
    await api.classDelete(id);
    setClasses((list) => list.filter((x) => x.id !== id));
  }, []);

  const value = useMemo(
    () => ({
      tasks,
      classes,
      openId,
      open,
      get,
      create,
      update,
      updateStudent,
      remove,
      saveClass,
      removeClass,
      flush,
    }),
    [
      tasks,
      classes,
      openId,
      open,
      get,
      create,
      update,
      updateStudent,
      remove,
      saveClass,
      removeClass,
      flush,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTasks() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTasks must be used inside <TasksProvider>");
  return ctx;
}
