import { Loader2, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { checkForUpdate, useUpdate } from "./update";

/** "Check for updates" next to the version on Home, with the result of the last check. */
export function UpdateCheck() {
  const { t } = useTranslation();
  const update = useUpdate();
  const checking = update.status === "checking";
  const busy = checking || update.status === "downloading" || update.status === "installing";

  return (
    <>
      <Button size="sm" variant="ghost" disabled={busy} onClick={() => void checkForUpdate(true)}>
        {checking ? <Loader2 className="animate-spin" /> : <RefreshCw />}
        {checking ? t("update.checking") : t("update.check")}
      </Button>
      {update.status === "none" && (
        <span className="text-muted-foreground">{t("update.none")}</span>
      )}
      {update.status === "available" && (
        <span>{t("update.available", { version: update.version })}</span>
      )}
      {update.status === "error" && update.version === null && (
        <span className="text-destructive">{t("update.checkFailed")}</span>
      )}
    </>
  );
}
