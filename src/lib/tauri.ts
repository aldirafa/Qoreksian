import { invoke, isTauri } from "@tauri-apps/api/core";

export type AppInfo = {
  version: string;
  os: string;
  arch: string;
};

/** True when running inside the Tauri desktop shell, false in a plain browser (vite dev). */
export const inDesktop = (): boolean => isTauri();

/**
 * Asks the teacher to confirm, with the system's own dialog: `window.confirm` shows
 * nothing in some webviews and answers yes by itself.
 */
export async function confirmAction(message: string): Promise<boolean> {
  if (!inDesktop()) return window.confirm(message);
  const [{ ask }, { default: i18next }] = await Promise.all([
    import("@tauri-apps/plugin-dialog"),
    import("i18next"),
  ]);
  return ask(message, {
    title: "Qoreksian",
    kind: "warning",
    okLabel: i18next.t("common.yes"),
    cancelLabel: i18next.t("common.cancel"),
  });
}

export async function getAppInfo(): Promise<AppInfo | null> {
  if (!inDesktop()) return null;
  return invoke<AppInfo>("app_info");
}
