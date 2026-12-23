/**
 * App updates from GitHub Releases (Tauri updater). The app checks once when it opens;
 * a teacher can also check from Home. Nothing installs without a click, and never while
 * the AI is working, because installing restarts the app.
 */
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { useSyncExternalStore } from "react";
import { api } from "@/lib/api";

export type UpdateState =
  | { status: "idle" }
  | { status: "checking"; manual: boolean }
  | { status: "none" }
  | { status: "available"; version: string; notes: string }
  | { status: "downloading"; version: string; notes: string; done: number; total: number | null }
  | { status: "installing"; version: string; notes: string }
  | { status: "error"; message: string; version: string | null; notes: string };

let state: UpdateState = { status: "idle" };
let pending: Update | null = null;
/** The version the teacher put off with "Later"; it is not shown again until next start. */
let dismissed: string | null = null;
const listeners = new Set<() => void>();

function set(next: UpdateState) {
  state = next;
  for (const l of listeners) l();
}

/** The part of the release notes meant for the app: everything above a `---` line. */
export function appNotes(body: string | undefined): string {
  if (!body) return "";
  const cut = body.split(/^\s*---\s*$/m)[0] ?? "";
  // Plain text in the app: drop Markdown emphasis and code marks.
  return cut.replace(/\*\*|`/g, "").trim();
}

function message(e: unknown): string {
  if (e instanceof Error) return e.message;
  return typeof e === "string" ? e : String(e);
}

/**
 * Looks for a newer version. A check that started on its own fails quietly (the laptop
 * may simply be offline); one the teacher asked for reports the error.
 */
export async function checkForUpdate(manual: boolean): Promise<void> {
  if (state.status === "checking" || state.status === "downloading") return;
  if (state.status === "installing") return;
  set({ status: "checking", manual });
  try {
    const update = await check();
    pending = update;
    if (!update) return set({ status: "none" });
    if (manual && dismissed === update.version) dismissed = null;
    set({ status: "available", version: update.version, notes: appNotes(update.body) });
  } catch (e) {
    pending = null;
    set(
      manual
        ? { status: "error", message: message(e), version: null, notes: "" }
        : { status: "idle" },
    );
  }
}

/** Downloads and installs the update, then restarts the app. */
export async function installUpdate(): Promise<void> {
  const update = pending;
  if (!update) return;
  const version = update.version;
  const notes = appNotes(update.body);
  set({ status: "downloading", version, notes, done: 0, total: null });
  try {
    // llama-server lives in the app folder; on Windows a running copy blocks the installer.
    await api.engineStop().catch(() => undefined);
    let done = 0;
    let total: number | null = null;
    await update.downloadAndInstall((event) => {
      if (event.event === "Started") total = event.data.contentLength ?? null;
      else if (event.event === "Progress") done += event.data.chunkLength;
      else if (event.event === "Finished") return set({ status: "installing", version, notes });
      set({ status: "downloading", version, notes, done, total });
    });
    set({ status: "installing", version, notes });
    await relaunch();
  } catch (e) {
    set({ status: "error", message: message(e), version, notes });
  }
}

export function dismissUpdate() {
  if (state.status === "available" || state.status === "error") {
    dismissed = state.version;
    set({ ...state });
  }
}

export function isDismissed(version: string | null): boolean {
  return version !== null && version === dismissed;
}

export function useUpdate(): UpdateState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
