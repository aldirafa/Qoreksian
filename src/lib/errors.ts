import type { TFunction } from "i18next";
import { isAppError } from "@/lib/api";

const KNOWN = new Set([
  "network",
  "disk_space",
  "checksum",
  "invalid_file",
  "cancelled",
  "busy",
  "engine",
  "gpu_faulty",
  "gpu_faulty_switched",
  "document_unsupported",
  "document_empty",
  "document_corrupt",
]);

/** A translated, teacher-friendly message plus the technical detail for support. */
export function describeError(t: TFunction, e: unknown): { message: string; detail?: string } {
  if (isAppError(e)) {
    const key = KNOWN.has(e.kind) ? e.kind : "generic";
    return {
      message: t(`errors.${key}`),
      detail:
        e.kind === "cancelled" || e.kind.startsWith("gpu_faulty") || e.kind.startsWith("document_")
          ? undefined
          : e.message,
    };
  }
  return { message: t("errors.generic"), detail: String(e) };
}
