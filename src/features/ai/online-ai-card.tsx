import {
  CheckCircle2,
  Cloud,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  ShieldCheck,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAiOwner } from "@/lib/ai-lock";
import { inDesktop } from "@/lib/tauri";
import { cn } from "@/lib/utils";
import { deleteAiKey, hasAiKey, saveAiKey } from "./client";
import { AI_PROVIDERS, AiError, type AiProvider, modelFor, PROVIDERS } from "./providers";
import {
  AI_MODES,
  type AiMode,
  type AiSettings,
  consented,
  setAiSettings,
  useAiSettings,
} from "./settings";

/** Lets the teacher keep everything local (the default), or send work to an online AI. */
export function OnlineAiCard() {
  const { t } = useTranslation();
  const settings = useAiSettings();
  const desktop = inDesktop();
  // Changing where answers go mid-run would mix two AIs in one class: wait for the run.
  const busy = useAiOwner() !== null;
  const update = (patch: Partial<AiSettings>) => setAiSettings({ ...settings, ...patch });
  const online = settings.mode !== "local";

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Cloud className="size-5" aria-hidden />
          {t("onlineAi.title")}
        </CardTitle>
        <CardDescription>{t("onlineAi.desc")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {!desktop ? (
          <Alert>
            <TriangleAlert />
            <AlertDescription>{t("onlineAi.desktopOnly")}</AlertDescription>
          </Alert>
        ) : (
          <>
            <ModePicker
              value={settings.mode}
              disabled={busy}
              onChange={(mode) => update({ mode })}
            />
            {busy && <p className="text-muted-foreground text-sm">{t("onlineAi.busy")}</p>}
            {online && <ServiceSetup settings={settings} onChange={update} disabled={busy} />}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function ModePicker({
  value,
  onChange,
  disabled,
}: {
  value: AiMode;
  onChange: (mode: AiMode) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  return (
    <fieldset className="flex flex-col gap-2" disabled={disabled}>
      <legend className="mb-2 font-medium">{t("onlineAi.modeTitle")}</legend>
      <div className="grid gap-3 lg:grid-cols-3">
        {AI_MODES.map((mode) => (
          <label
            key={mode}
            className={cn(
              "flex cursor-pointer flex-col gap-2 rounded-lg border p-4 text-sm transition-colors",
              "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
              value === mode ? "border-primary bg-accent" : "hover:bg-accent/50",
              disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <span className="flex items-center gap-2 font-medium text-base">
              <input
                type="radio"
                name="online-ai-mode"
                value={mode}
                checked={value === mode}
                onChange={() => onChange(mode)}
                className="accent-primary"
              />
              {t(`onlineAi.mode.${mode}.name`)}
            </span>
            <span className="text-muted-foreground">{t(`onlineAi.mode.${mode}.summary`)}</span>
            <span>
              <span className="font-medium text-green-700 dark:text-green-400">
                {t("onlineAi.benefits")}:
              </span>{" "}
              {t(`onlineAi.mode.${mode}.benefits`)}
            </span>
            <span>
              <span className="font-medium text-amber-700 dark:text-amber-400">
                {t("onlineAi.risks")}:
              </span>{" "}
              {t(`onlineAi.mode.${mode}.risks`)}
            </span>
            <span>
              <span className="font-medium">{t("onlineAi.sent")}:</span>{" "}
              {t(`onlineAi.mode.${mode}.sent`)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ServiceSetup({
  settings,
  onChange,
  disabled,
}: {
  settings: AiSettings;
  onChange: (patch: Partial<AiSettings>) => void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const provider = settings.provider;
  const info = PROVIDERS[provider];
  const scope = settings.mode === "all" ? "all" : "read";
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [keyText, setKeyText] = useState("");
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const modelId = useId();
  const urlId = useId();
  const keyId = useId();

  const refreshKey = useCallback(async () => {
    try {
      setHasKey(await hasAiKey(provider));
      setKeyError(null);
    } catch (e) {
      setHasKey(false);
      setKeyError(e instanceof AiError ? t(`onlineAi.error.${e.code}`) : String(e));
    }
  }, [provider, t]);

  useEffect(() => {
    setHasKey(null);
    setKeyText("");
    void refreshKey();
  }, [refreshKey]);

  const customReady =
    provider !== "custom" ||
    (settings.customBaseUrl.trim() !== "" && settings.models.custom.trim() !== "");
  const keyReady = !info.keyRequired || hasKey === true;
  const agreed = consented(settings);
  const active = agreed && keyReady && customReady;

  const storeKey = async () => {
    setKeyBusy(true);
    setKeyError(null);
    try {
      await saveAiKey(provider, keyText);
      setKeyText("");
      await refreshKey();
    } catch (e) {
      setKeyError(e instanceof AiError ? t(`onlineAi.error.${e.code}`) : t("onlineAi.badKey"));
    } finally {
      setKeyBusy(false);
    }
  };

  const removeKey = async () => {
    setKeyBusy(true);
    try {
      await deleteAiKey(provider);
      await refreshKey();
    } finally {
      setKeyBusy(false);
    }
  };

  const setConsent = (consent: AiSettings["consent"]) => onChange({ consent });

  return (
    <fieldset className="flex flex-col gap-4 rounded-lg border p-4" disabled={disabled}>
      <legend className="px-1 font-medium">{t("onlineAi.serviceTitle")}</legend>
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex flex-col gap-1.5">
          <span className="font-medium text-sm">{t("onlineAi.provider")}</span>
          <Select value={provider} onValueChange={(v) => onChange({ provider: v as AiProvider })}>
            <SelectTrigger className="w-60" aria-label={t("onlineAi.provider")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AI_PROVIDERS.map((p) => (
                <SelectItem key={p} value={p}>
                  {PROVIDERS[p].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={modelId} className="font-medium text-sm">
            {t("onlineAi.model")}
          </label>
          <Input
            id={modelId}
            className="w-64 font-mono text-sm"
            value={settings.models[provider]}
            placeholder={info.defaultModel || t("onlineAi.modelPlaceholder")}
            spellCheck={false}
            onChange={(e) =>
              onChange({ models: { ...settings.models, [provider]: e.target.value } })
            }
          />
        </div>
        {provider === "custom" && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={urlId} className="font-medium text-sm">
              {t("onlineAi.baseUrl")}
            </label>
            <Input
              id={urlId}
              className="w-72 font-mono text-sm"
              value={settings.customBaseUrl}
              placeholder="http://localhost:11434/v1"
              spellCheck={false}
              onChange={(e) => onChange({ customBaseUrl: e.target.value })}
            />
          </div>
        )}
      </div>
      <p className="text-muted-foreground text-sm">{t(`onlineAi.hint.${provider}`)}</p>

      <div className="flex flex-col gap-2">
        <span className="flex items-center gap-2 font-medium text-sm">
          <KeyRound className="size-4" aria-hidden />
          {info.keyRequired ? t("onlineAi.key") : t("onlineAi.keyOptional")}
        </span>
        {hasKey ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">{t("onlineAi.keySaved")}</span>
            <Button variant="outline" onClick={removeKey} disabled={keyBusy}>
              <Trash2 />
              {t("onlineAi.keyDelete")}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Input
              id={keyId}
              type="password"
              autoComplete="off"
              className="w-72"
              value={keyText}
              aria-label={t("onlineAi.key")}
              placeholder={t("onlineAi.keyPlaceholder")}
              onChange={(e) => setKeyText(e.target.value)}
            />
            <Button onClick={storeKey} disabled={keyBusy || keyText.trim() === ""}>
              {keyBusy ? <LoaderCircle className="animate-spin" /> : <KeyRound />}
              {t("onlineAi.keySave")}
            </Button>
            {info.keyUrl && (
              <a
                href={info.keyUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 font-medium text-primary text-sm underline-offset-4 hover:underline"
              >
                <ExternalLink className="size-4" aria-hidden />
                {t("onlineAi.getKey")}
              </a>
            )}
          </div>
        )}
        <p className="text-muted-foreground text-xs">{t("onlineAi.keyPrivacy")}</p>
        {keyError && <p className="text-destructive text-sm">{keyError}</p>}
      </div>

      {keyReady && customReady && !agreed && (
        <Alert>
          <ShieldCheck />
          <AlertTitle>{t(`onlineAi.consentTitle.${scope}`, { provider: info.label })}</AlertTitle>
          <AlertDescription className="flex flex-col gap-3">
            <p>{t(`onlineAi.consentText.${scope}`, { provider: info.label })}</p>
            <Button
              className="self-start"
              onClick={() =>
                setConsent({
                  ...settings.consent,
                  [provider]: { at: new Date().toISOString(), scope },
                })
              }
            >
              {t("onlineAi.consentAgree", { provider: info.label })}
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {active ? (
        <p className="flex items-center gap-2 text-sm">
          <CheckCircle2 className="size-4 text-green-700 dark:text-green-400" aria-hidden />
          {t(`onlineAi.active.${scope}`, {
            provider: info.label,
            model: modelFor(provider, settings.models[provider]),
          })}
        </p>
      ) : (
        <p className="text-muted-foreground text-sm">{t("onlineAi.notActive")}</p>
      )}

      {settings.consent[provider] && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-muted-foreground text-sm">
          <span>
            {t(`onlineAi.consentGiven.${settings.consent[provider]?.scope ?? "read"}`, {
              provider: info.label,
            })}
          </span>
          <button
            type="button"
            className="min-h-9 font-medium text-primary underline-offset-4 hover:underline"
            onClick={() => {
              const consent = { ...settings.consent };
              delete consent[provider];
              setConsent(consent);
            }}
          >
            {t("onlineAi.consentRevoke")}
          </button>
        </div>
      )}
    </fieldset>
  );
}
