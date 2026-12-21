/**
 * The AI works on one thing at a time (one model, one slot). This records who is using
 * it, so a page can say "wait" instead of starting a second job that would cancel or
 * slow down the first: grading one answer, reading a rubric, or a class queue.
 */
import { useSyncExternalStore } from "react";

export type AiUser = "single" | "queue";

let owner: AiUser | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export const aiLock = {
  /** Takes the AI for `who`. False when someone else has it. */
  take(who: AiUser): boolean {
    if (owner && owner !== who) return false;
    owner = who;
    emit();
    return true;
  },
  release(who: AiUser) {
    if (owner !== who) return;
    owner = null;
    emit();
  },
  owner: () => owner,
};

/** Who is using the AI right now, or null. */
export function useAiOwner(): AiUser | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => owner,
  );
}
