import { GraduationCap, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { LanguageSelect } from "@/components/language-select";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { type AppInfo, getAppInfo, inDesktop } from "@/lib/tauri";

export default function App() {
  const { t } = useTranslation();
  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    getAppInfo()
      .then(setInfo)
      .catch((e: unknown) => console.error("app_info failed", e));
  }, []);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-4 border-b px-6 py-3">
        <div className="flex items-center gap-2">
          <GraduationCap className="size-6" aria-hidden />
          <h1 className="font-semibold text-lg">{t("app.name")}</h1>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSelect />
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-6">
        <p className="text-muted-foreground">{t("app.tagline")}</p>

        <Card>
          <CardHeader>
            <CardTitle>{t("home.status_title")}</CardTitle>
            <CardDescription>{t("home.status_desc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-muted-foreground">{t("home.runtime")}</dt>
              <dd>{inDesktop() ? t("home.runtime_desktop") : t("home.runtime_browser")}</dd>
              {info && (
                <>
                  <dt className="text-muted-foreground">{t("home.version")}</dt>
                  <dd>{info.version}</dd>
                  <dt className="text-muted-foreground">{t("home.platform")}</dt>
                  <dd>
                    {info.os} / {info.arch}
                  </dd>
                </>
              )}
            </dl>
          </CardContent>
        </Card>

        <p className="flex items-center gap-2 text-muted-foreground text-sm">
          <ShieldCheck className="size-4" aria-hidden />
          {t("home.privacy")}
        </p>
      </main>
    </div>
  );
}
