import { invoke, isTauri } from "@tauri-apps/api/core";

export type AppInfo = {
  version: string;
  os: string;
  arch: string;
};

/** True when running inside the Tauri desktop shell, false in a plain browser (vite dev). */
export const inDesktop = (): boolean => isTauri();

export async function getAppInfo(): Promise<AppInfo | null> {
  if (!inDesktop()) return null;
  return invoke<AppInfo>("app_info");
}
