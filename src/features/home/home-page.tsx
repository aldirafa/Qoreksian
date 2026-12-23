import { ClipboardCheck, Cloud, ShieldCheck, Sparkles, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PROVIDERS } from "@/features/ai/providers";
import { consented, useAiSettings } from "@/features/ai/settings";
import { EngineStateBadge } from "@/features/models/engine-card";
import { UpdateCheck } from "@/features/update/update-check";
import { useAppState } from "@/lib/app-state";
import { type AppInfo, getAppInfo, inDesktop } from "@/lib/tauri";

export function HomePage({
  onGoToModels,
  onGoToGrading,
  onGoToTasks,
  onShowGuide,
}: {
  onGoToModels: () => void;
  onGoToGrading: () => void;
  onGoToTasks: () => void;
  onShowGuide: () => void;
}) {
  const { t } = useTranslation();
  const ai = useAiSettings();
  const online = consented(ai) && ai.mode !== "local" ? ai.mode : null;
  const { models, engine } = useAppState();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const desktop = inDesktop();
  const needsModel = desktop && models.length > 0 && !models.some((m) => m.installed);

  useEffect(() => {
    getAppInfo()
      .then(setInfo)
      .catch((e: unknown) => console.error("app_info failed", e));
  }, []);

  return (
    <>
      <p className="text-muted-foreground">{t("app.tagline")}</p>

      {needsModel && (
        <Card className="ring-2 ring-primary/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="size-5" aria-hidden />
              {t("home.setupTitle")}
            </CardTitle>
            <CardDescription>{t("home.setupDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={onGoToModels}>{t("home.setupAction")}</Button>
          </CardContent>
        </Card>
      )}

      {desktop && !needsModel && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardCheck className="size-5" aria-hidden />
              {t("home.gradeTitle")}
            </CardTitle>
            <CardDescription>{t("home.gradeDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={onGoToGrading}>{t("home.gradeAction")}</Button>
          </CardContent>
        </Card>
      )}

      {desktop && !needsModel && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="size-5" aria-hidden />
              {t("home.classTitle")}
            </CardTitle>
            <CardDescription>{t("home.classDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button variant="outline" onClick={onGoToTasks}>
              {t("home.classAction")}
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t("home.status_title")}</CardTitle>
          <CardDescription>{t("home.status_desc")}</CardDescription>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t("home.runtime")}</dt>
            <dd>{desktop ? t("home.runtime_desktop") : t("home.runtime_browser")}</dd>
            {info && (
              <>
                <dt className="text-muted-foreground">{t("home.version")}</dt>
                <dd className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {info.version}
                  {desktop && <UpdateCheck />}
                </dd>
                <dt className="text-muted-foreground">{t("home.platform")}</dt>
                <dd>
                  {info.os} / {info.arch}
                </dd>
              </>
            )}
            {desktop && (
              <>
                <dt className="text-muted-foreground">{t("home.engine")}</dt>
                <dd>
                  <EngineStateBadge status={engine} />
                </dd>
              </>
            )}
          </dl>
        </CardContent>
      </Card>

      <p className="flex items-center gap-2 text-muted-foreground text-sm">
        {online ? (
          <>
            <Cloud className="size-4" aria-hidden />
            {t(`onlineAi.homePrivacy.${online}`, { provider: PROVIDERS[ai.provider].label })}
          </>
        ) : (
          <>
            <ShieldCheck className="size-4" aria-hidden />
            {t("home.privacy")}
          </>
        )}
      </p>
      {desktop && (
        <Button variant="link" className="self-start px-0" onClick={onShowGuide}>
          {t("onboarding.reopen")}
        </Button>
      )}
    </>
  );
}
