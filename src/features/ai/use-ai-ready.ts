import { useAppState } from "@/lib/app-state";
import { useAiSettings, usesOnline } from "./settings";

/** Whether the AI can take work now, per use: online, or on the local engine that is running. */
export function useAiReady() {
  const { engine } = useAppState();
  const settings = useAiSettings();
  const local = engine?.state === "ready";
  const readOnline = usesOnline(settings, "read");
  const gradeOnline = usesOnline(settings, "grade");
  return {
    local,
    readOnline,
    gradeOnline,
    read: readOnline || local,
    grade: gradeOnline || local,
  };
}
