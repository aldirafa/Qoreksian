import {
  BatteryCharging,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  LayoutTemplate,
  Lightbulb,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Page } from "@/App";
import { Button } from "@/components/ui/button";
import { useAppState } from "@/lib/app-state";
import { formatBytes } from "@/lib/format";
import { preferences } from "@/lib/preferences";
import { cn } from "@/lib/utils";

const STEPS = ["welcome", "model", "tips", "start"] as const;

/**
 * The first-run guide: what Qoreksian does and promises, getting the AI ready, a few
 * tips, and where to start. Shown once; the Home page can open it again.
 */
export function Onboarding({ onClose }: { onClose: (go?: Page) => void }) {
  const { t, i18n } = useTranslation();
  const { hardware, models } = useAppState();
  const [step, setStep] = useState(0);
  const name = STEPS[step] ?? "welcome";
  const installed = models.filter((m) => m.installed);

  function finish(go?: Page) {
    preferences.setOnboarded();
    onClose(go);
  }

  let body: ReactNode;
  if (name === "welcome")
    body = (
      <div className="flex flex-col gap-4">
        <p>{t("onboarding.welcome.intro")}</p>
        <Point icon={ShieldCheck} title={t("onboarding.welcome.privacyTitle")}>
          {t("onboarding.welcome.privacy")}
        </Point>
        <Point icon={GraduationCap} title={t("onboarding.welcome.teacherTitle")}>
          {t("onboarding.welcome.teacher")}
        </Point>
      </div>
    );
  else if (name === "model")
    body = (
      <div className="flex flex-col gap-4">
        <p>{t("onboarding.model.intro")}</p>
        {hardware && (
          <p className="rounded-md border p-3 text-sm">
            {t("onboarding.model.laptop", {
              ram: formatBytes(hardware.totalMemory, i18n.language),
              tier: t(`tier.${hardware.recommendedTier}`),
            })}
          </p>
        )}
        {installed.length > 0 ? (
          <p className="flex items-center gap-2 text-sm">
            <CheckCircle2 className="size-4 text-green-600" aria-hidden />
            {t("onboarding.model.ready", {
              names: installed.map((m) => t(`tier.${m.spec.tier}`)).join(", "),
            })}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-sm">{t("onboarding.model.missing")}</p>
            <Button className="self-start" onClick={() => finish("models")}>
              <Sparkles />
              {t("onboarding.model.go")}
            </Button>
          </div>
        )}
      </div>
    );
  else if (name === "tips")
    body = (
      <div className="flex flex-col gap-4">
        <Point icon={BatteryCharging} title={t("onboarding.tips.powerTitle")}>
          {t("onboarding.tips.power")}
        </Point>
        <Point icon={Lightbulb} title={t("onboarding.tips.checkTitle")}>
          {t("onboarding.tips.check")}
        </Point>
        <Point icon={ClipboardCheck} title={t("onboarding.tips.notesTitle")}>
          {t("onboarding.tips.notes")}
        </Point>
      </div>
    );
  else
    body = (
      <div className="grid gap-3">
        <Choice
          icon={ClipboardCheck}
          title={t("onboarding.start.one")}
          desc={t("onboarding.start.oneDesc")}
          onClick={() => finish("grading")}
        />
        <Choice
          icon={Users}
          title={t("onboarding.start.class")}
          desc={t("onboarding.start.classDesc")}
          onClick={() => finish("tasks")}
        />
        <Choice
          icon={LayoutTemplate}
          title={t("onboarding.start.templates")}
          desc={t("onboarding.start.templatesDesc")}
          onClick={() => finish("rubrics")}
        />
      </div>
    );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
    >
      {/* A fixed height keeps Next in the same place on every step. */}
      <div className="flex h-[34rem] max-h-full w-full max-w-xl flex-col gap-5 overflow-y-auto rounded-xl border bg-card p-6 shadow-lg">
        <div className="flex items-center justify-between gap-4">
          <h2 id="onboarding-title" className="font-semibold text-xl">
            {t(`onboarding.${name}.title`)}
          </h2>
          <span className="text-muted-foreground text-sm">
            {t("onboarding.step", { n: step + 1, total: STEPS.length })}
          </span>
        </div>
        <div className="flex-1">{body}</div>
        <div className="flex items-center justify-between gap-2 pt-2">
          <Button variant="ghost" onClick={() => finish()}>
            {step === STEPS.length - 1 ? t("onboarding.close") : t("onboarding.skip")}
          </Button>
          <div className="flex items-center gap-2">
            <div className="mr-2 flex gap-1" aria-hidden>
              {STEPS.map((s, i) => (
                <span
                  key={s}
                  className={cn("size-2 rounded-full bg-muted", i === step && "bg-primary")}
                />
              ))}
            </div>
            {step > 0 && (
              <Button variant="outline" onClick={() => setStep(step - 1)}>
                {t("onboarding.back")}
              </Button>
            )}
            {step < STEPS.length - 1 && (
              <Button autoFocus onClick={() => setStep(step + 1)}>
                {t("onboarding.next")}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Point({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof ShieldCheck;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3">
      <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
      <div className="flex flex-col gap-1 text-sm">
        <span className="font-medium">{title}</span>
        <span className="text-muted-foreground">{children}</span>
      </div>
    </div>
  );
}

function Choice({
  icon: Icon,
  title,
  desc,
  onClick,
}: {
  icon: typeof ShieldCheck;
  title: string;
  desc: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-start gap-3 rounded-lg border p-4 text-left transition-colors hover:bg-accent"
    >
      <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
      <span className="flex flex-col gap-1">
        <span className="font-medium">{title}</span>
        <span className="text-muted-foreground text-sm">{desc}</span>
      </span>
    </button>
  );
}
