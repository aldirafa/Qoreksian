import { AlertTriangle, Loader2, Power, PowerOff, Zap } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api, type EngineState, type EngineStatus } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { describeError } from "@/lib/errors";
import { formatBytes, formatSeconds } from "@/lib/format";

const STATE_VARIANT: Record<EngineState, "secondary" | "warning" | "success" | "destructive"> = {
  stopped: "secondary",
  starting: "warning",
  ready: "success",
  failed: "destructive",
};

export function EngineStateBadge({ status }: { status: EngineStatus | null }) {
  const { t } = useTranslation();
  const state = status?.state ?? "stopped";
  return (
    <Badge variant={STATE_VARIANT[state]}>
      {state === "starting" && <Loader2 className="animate-spin" />}
      {t(`engine.state.${state}`)}
    </Badge>
  );
}

export function AcceleratorText({ status }: { status: EngineStatus }) {
  const { t } = useTranslation();
  const a = status.accelerator;
  if (!a.backend) return <>{t("engine.cpu")}</>;
  return <>{t("engine.gpu", { backend: a.backend, device: a.device ?? "?" })}</>;
}

/** Start/stop the AI engine and show what hardware it runs on. */
export function EngineCard() {
  const { t, i18n } = useTranslation();
  const { models, engine, engineAvailable, hardware, setEngine } = useAppState();
  const installed = models.filter((m) => m.installed);
  const preferred =
    installed.find((m) => m.spec.id === engine?.modelId) ??
    installed.find((m) => m.spec.tier === hardware?.recommendedTier) ??
    installed[0];
  const [choice, setChoice] = useState<string | undefined>();
  const selected = choice ?? preferred?.spec.id;
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const [log, setLog] = useState<string[] | null>(null);
  const starting = engine?.state === "starting";

  async function start() {
    if (!selected) return;
    setError(null);
    setLog(null);
    setEngine({
      state: "starting",
      modelId: selected,
      loadMs: null,
      memoryBytes: null,
      accelerator: { backend: null, device: null, memoryMib: null },
      error: null,
    });
    try {
      setEngine(await api.engineStart(selected));
    } catch (e) {
      setError(describeError(t, e));
      setEngine(await api.engineStatus());
    }
  }

  async function stop() {
    setEngine(await api.engineStop());
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <CardTitle className="flex items-center gap-2">
            <Zap className="size-5" aria-hidden />
            {t("home.engine")}
          </CardTitle>
          <EngineStateBadge status={engine} />
        </div>
        {starting && <CardDescription>{t("engine.loadingHint")}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!engineAvailable && (
          <p className="flex items-center gap-2 text-destructive text-sm">
            <AlertTriangle className="size-4" aria-hidden />
            {t("engine.missing")}
          </p>
        )}
        {installed.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t("engine.noModel")}</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Select value={selected} onValueChange={setChoice} disabled={starting}>
              <SelectTrigger className="w-64" aria-label="Model">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {installed.map((m) => (
                  <SelectItem key={m.spec.id} value={m.spec.id}>
                    {t(`tier.${m.spec.tier}`)}: {m.spec.displayName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={!engineAvailable || starting || !selected}
              onClick={() => void start()}
            >
              <Power />
              {t("engine.start")}
            </Button>
            {engine && engine.state !== "stopped" && (
              <Button variant="outline" onClick={() => void stop()}>
                <PowerOff />
                {t("engine.stop")}
              </Button>
            )}
          </div>
        )}

        {engine?.state === "ready" && (
          <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
            <dt className="text-muted-foreground">{t("engine.accelerator")}</dt>
            <dd>
              <AcceleratorText status={engine} />
            </dd>
            {engine.memoryBytes != null && (
              <>
                <dt className="text-muted-foreground">{t("engine.memory")}</dt>
                <dd>{formatBytes(engine.memoryBytes, i18n.language)}</dd>
              </>
            )}
            {engine.loadMs != null && (
              <>
                <dt className="text-muted-foreground">{t("engine.loadTime")}</dt>
                <dd>{formatSeconds(engine.loadMs, i18n.language)}</dd>
              </>
            )}
          </dl>
        )}

        {(error || engine?.state === "failed") && (
          <div className="flex flex-col gap-2 text-sm">
            <p className="text-destructive">
              {error?.message ?? t("errors.engine")}{" "}
              <span className="font-mono text-xs opacity-80">{error?.detail ?? engine?.error}</span>
            </p>
            <Button
              variant="link"
              className="self-start px-0"
              onClick={() => void api.engineLog().then(setLog)}
            >
              {t("engine.showLog")}
            </Button>
            {log && (
              <pre className="max-h-64 overflow-auto rounded-md bg-muted p-3 font-mono text-xs">
                {log.join("\n")}
              </pre>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
