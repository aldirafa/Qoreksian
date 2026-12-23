import { Download, Loader2, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useAiOwner } from "@/lib/ai-lock";
import { dismissUpdate, installUpdate, isDismissed, useUpdate } from "./update";

/** Shown at the top of every page when a newer version is out, or while it installs. */
export function UpdateBanner() {
  const { t } = useTranslation();
  const update = useUpdate();
  const busy = useAiOwner() !== null;

  if (update.status === "downloading" || update.status === "installing") {
    const pct =
      update.status === "downloading" && update.total
        ? Math.min(100, Math.round((update.done / update.total) * 100))
        : null;
    return (
      <Alert>
        <Loader2 className="animate-spin" />
        <AlertTitle>
          {update.status === "installing"
            ? t("update.installing", { version: update.version })
            : t("update.downloading", { version: update.version })}
        </AlertTitle>
        <AlertDescription className="flex flex-col gap-2">
          {pct !== null && <Progress value={pct} aria-label={t("update.downloadProgress")} />}
          <span>{t("update.restartNote")}</span>
        </AlertDescription>
      </Alert>
    );
  }

  const failedInstall = update.status === "error" && update.version !== null;
  if (update.status !== "available" && !failedInstall) return null;
  if (isDismissed(update.version)) return null;

  return (
    <Alert>
      <Download />
      <AlertTitle>{t("update.available", { version: update.version })}</AlertTitle>
      <AlertDescription className="flex flex-col gap-3">
        {update.notes && (
          <div className="max-h-40 overflow-y-auto whitespace-pre-line text-sm">{update.notes}</div>
        )}
        {update.status === "error" && (
          <p className="text-destructive">
            {t("update.failed")} <span className="font-mono text-xs">{update.message}</span>
          </p>
        )}
        {busy && <p>{t("update.busy")}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => void installUpdate()}>
            <RefreshCw />
            {t("update.install")}
          </Button>
          <Button size="sm" variant="ghost" onClick={dismissUpdate}>
            {t("update.later")}
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
