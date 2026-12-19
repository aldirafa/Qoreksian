import { Check, ClipboardCopy, Gauge, Loader2, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type BenchmarkResult,
  type BenchmarkStep,
  formatReport,
  runBenchmark,
  type StepResult,
} from "@/features/benchmark/benchmark";
import type { FeedbackStyle } from "@/features/grading/feedback-style";
import { FeedbackStylePicker } from "@/features/grading/feedback-style-picker";
import { AcceleratorText, EngineStateBadge, GpuCheckNote } from "@/features/models/engine-card";
import { useAppState } from "@/lib/app-state";
import { describeError } from "@/lib/errors";
import { formatNumber, formatSeconds } from "@/lib/format";
import { preferences } from "@/lib/preferences";
import { getAppInfo } from "@/lib/tauri";

export function BenchmarkPage({ onGoToModels }: { onGoToModels: () => void }) {
  const { t } = useTranslation();
  const { engine, hardware, models, refreshEngine } = useAppState();
  const [step, setStep] = useState<BenchmarkStep | null>(null);
  const [result, setResult] = useState<BenchmarkResult | null>(null);
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [appVersion, setAppVersion] = useState("-");
  const [style, setStyle] = useState<FeedbackStyle>(preferences.feedbackStyle);

  function chooseStyle(s: FeedbackStyle) {
    setStyle(s);
    preferences.setFeedbackStyle(s);
  }

  useEffect(() => {
    void getAppInfo().then((i) => i && setAppVersion(`${i.version} (${i.os}/${i.arch})`));
  }, []);

  const ready = engine?.state === "ready";
  const model = models.find((m) => m.spec.id === engine?.modelId);

  async function start() {
    setError(null);
    setResult(null);
    setCopied(false);
    try {
      const r = await runBenchmark(style, setStep);
      await refreshEngine();
      setResult(r);
    } catch (e) {
      setError(describeError(t, e));
      // The engine may have moved to the CPU after a GPU fault.
      await refreshEngine();
    } finally {
      setStep(null);
    }
  }

  async function copy() {
    if (!result) return;
    await navigator.clipboard.writeText(
      formatReport({
        appVersion,
        hardware,
        engine,
        modelName: model ? `${model.spec.displayName} (${model.spec.tier})` : "-",
        result,
      }),
    );
    setCopied(true);
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-semibold text-2xl">{t("benchmark.title")}</h2>
        <p className="text-muted-foreground">{t("benchmark.desc")}</p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle className="flex items-center gap-2">
              <Gauge className="size-5" aria-hidden />
              {model
                ? `${t(`tier.${model.spec.tier}`)}: ${model.spec.displayName}`
                : t("home.engine")}
            </CardTitle>
            <EngineStateBadge status={engine} />
          </div>
          {engine && ready && (
            <CardDescription>
              <AcceleratorText status={engine} />
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {engine && <GpuCheckNote status={engine} />}
          {!ready ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-muted-foreground text-sm">{t("benchmark.needEngine")}</span>
              <Button variant="outline" onClick={onGoToModels}>
                {t("nav.models")}
              </Button>
            </div>
          ) : (
            <FeedbackStylePicker value={style} onChange={chooseStyle} disabled={step !== null} />
          )}
          {ready && (
            <div className="flex flex-wrap items-center gap-3">
              <Button disabled={step !== null} onClick={() => void start()}>
                {step ? <Loader2 className="animate-spin" /> : <Play />}
                {step ? t("benchmark.running") : t("benchmark.run")}
              </Button>
              {step && (
                <span className="text-muted-foreground text-sm">
                  {t(`benchmark.steps.${step}`)}
                </span>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>
            <p>{error.message}</p>
            {error.detail && <p className="font-mono text-xs opacity-80">{error.detail}</p>}
          </AlertDescription>
        </Alert>
      )}

      {result && (
        <Card>
          <CardHeader>
            <CardTitle>{t("benchmark.results")}</CardTitle>
            <CardDescription>
              {t("benchmark.feedbackUsed", { style: t(`feedback.${result.style}.name`) })}.{" "}
              {t("benchmark.reportHint")}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <ResultsTable result={result} />
            <SampleOutput step={result.grading[0]} />
            {result.vision && !result.vision.error && (
              <div className="text-sm">
                <p className="mb-1 font-medium">{t("benchmark.visionText")}</p>
                <p className="rounded-md bg-muted p-3">{result.vision.result.content}</p>
              </div>
            )}
            <Button className="self-start" onClick={() => void copy()}>
              {copied ? <Check /> : <ClipboardCopy />}
              {copied ? t("common.copied") : t("benchmark.copyReport")}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function ResultsTable({ result }: { result: BenchmarkResult }) {
  const { t, i18n } = useTranslation();
  const speed = (v: number | null) =>
    v == null ? "-" : t("benchmark.tokPerSec", { value: formatNumber(v, i18n.language) });
  const rows: { label: string; step: StepResult; level?: number }[] = [
    ...result.grading.map((g, i) => ({
      label: `${t("benchmark.grading")} #${i + 1}`,
      step: g,
      level: g.parsed?.level,
    })),
    ...(result.vision ? [{ label: t("benchmark.vision"), step: result.vision }] : []),
  ];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="py-1 pr-4 font-normal" />
            <th className="py-1 pr-4 font-normal">{t("benchmark.time")}</th>
            <th className="py-1 pr-4 font-normal">{t("benchmark.promptSpeed")}</th>
            <th className="py-1 pr-4 font-normal">{t("benchmark.genSpeed")}</th>
            <th className="py-1 font-normal">{t("benchmark.level")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-t">
              <td className="py-2 pr-4">{r.label}</td>
              {r.step.error && !r.step.result.wallMs ? (
                <td colSpan={4} className="py-2 text-destructive">
                  {r.step.error}
                </td>
              ) : (
                <>
                  <td className="py-2 pr-4">
                    {formatSeconds(r.step.result.wallMs, i18n.language)}
                  </td>
                  <td className="py-2 pr-4">{speed(r.step.result.timings.promptPerSecond)}</td>
                  <td className="py-2 pr-4">{speed(r.step.result.timings.predictedPerSecond)}</td>
                  <td className="py-2">{r.level ?? "-"}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {result.consistent != null && (
        <p className="mt-3 text-sm">
          <span className="text-muted-foreground">{t("benchmark.consistent")}: </span>
          {result.consistent ? t("benchmark.consistentYes") : t("benchmark.consistentNo")}
        </p>
      )}
    </div>
  );
}

function SampleOutput({ step }: { step: StepResult | undefined }) {
  const { t } = useTranslation();
  const p = step?.parsed;
  if (!p) return null;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <p className="font-medium">{t("benchmark.sampleOutput")}</p>
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 rounded-md bg-muted p-3">
        <dt className="text-muted-foreground">{t("benchmark.level")}</dt>
        <dd>{p.level} / 4</dd>
        <dt className="text-muted-foreground">{t("benchmark.reason")}</dt>
        <dd>{p.alasan}</dd>
        <dt className="text-muted-foreground">{t("benchmark.evidence")}</dt>
        <dd>
          <ul className="list-disc pl-4">
            {p.bukti.map((b) => (
              <li key={b}>“{b}”</li>
            ))}
          </ul>
        </dd>
        <dt className="text-muted-foreground">{t("benchmark.suggestion")}</dt>
        <dd>{p.saran}</dd>
      </dl>
    </div>
  );
}
