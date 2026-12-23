import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/plugin-updater", () => ({ check: vi.fn() }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn() }));

import pkg from "../../../package.json";
import { appNotes } from "./update";

describe("appNotes", () => {
  it("keeps only the part above the --- line, as plain text", () => {
    const body = "**Baru**\n\n- Update `otomatis`.\n\n---\n\nInstaller belum ditandatangani.";
    expect(appNotes(body)).toBe("Baru\n\n- Update otomatis.");
  });

  it("handles missing notes", () => {
    expect(appNotes(undefined)).toBe("");
    expect(appNotes("")).toBe("");
  });
});

describe("CHANGELOG.md", () => {
  it("has a section for the current version, so a release has notes", () => {
    const changelog = readFileSync("CHANGELOG.md", "utf8");
    expect(changelog).toContain(`## [${pkg.version}]`);
  });
});
