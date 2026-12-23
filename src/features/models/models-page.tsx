import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FolderOpen,
  HardDrive,
  Info,
  Trash2,
  Usb,
} from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { OnlineAiCard } from "@/features/ai/online-ai-card";
import { EngineCard } from "@/features/models/engine-card";
import { api, isAppError, type ModelEntry, type TransferEvent } from "@/lib/api";
import { useAppState } from "@/lib/app-state";
import { describeError } from "@/lib/errors";
import { formatBytes, percent } from "@/lib/format";
import { confirmAction } from "@/lib/tauri";

type Transfer = {
  kind: "download" | "import";
  modelId?: string;
  fileName: string;
  done: number;
  total: number;
  verifying: boolean;
  bytesPerSec: number;
};

export function ModelsPage() {
  const { t, i18n } = useTranslation();
  const { hardware, models, engine, refreshModels, setEngine } = useAppState();
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [error, setError] = useState<{ message: string; detail?: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const speed = useRef<{ at: number; bytes: number } | null>(null);

  const onEvent = (kind: Transfer["kind"], modelId?: string) => (e: TransferEvent) => {
    if (e.event === "progress") {
      const now = performance.now();
      const prev = speed.current;
      let bytesPerSec = 0;
      if (prev && now > prev.at && e.doneBytes >= prev.bytes) {
        bytesPerSec = ((e.doneBytes - prev.bytes) / (now - prev.at)) * 1000;
      }
      speed.current = { at: now, bytes: e.doneBytes };
      setTransfer((cur) => ({
        kind,
        modelId,
        fileName: e.fileName,
        done: e.doneBytes,
        total: e.totalBytes,
        verifying: false,
        // Smooth the displayed speed a little.
        bytesPerSec: cur?.bytesPerSec ? cur.bytesPerSec * 0.7 + bytesPerSec * 0.3 : bytesPerSec,
      }));
    } else if (e.event === "verifying") {
      setTransfer((cur) => (cur ? { ...cur, verifying: true } : cur));
    } else if (e.event === "fileDone") {
      speed.current = null;
      void refreshModels();
    }
  };

  async function run(task: () => Promise<void>) {
    setError(null);
    setNotice(null);
    try {
      await task();
    } catch (e) {
      // Cancelling is the teacher's own choice, not an error.
      if (isAppError(e) && e.kind === "cancelled") setNotice(t("errors.cancelled"));
      else setError(describeError(t, e));
    } finally {
      setTransfer(null);
      speed.current = null;
      await refreshModels();
    }
  }

  const download = (m: ModelEntry) =>
    run(async () => {
      setTransfer({
        kind: "download",
        modelId: m.spec.id,
        fileName: m.files[0]?.fileName ?? "",
        done: 0,
        total: 0,
        verifying: false,
        bytesPerSec: 0,
      });
      await api.modelDownload(m.spec.id, onEvent("download", m.spec.id));
    });

  const importFrom = (directory: boolean) =>
    run(async () => {
      const picked = await openDialog({
        multiple: !directory,
        directory,
        filters: directory ? undefined : [{ name: "GGUF", extensions: ["gguf"] }],
      });
      if (!picked) return;
      const paths = Array.isArray(picked) ? picked : [picked];
      setTransfer({
        kind: "import",
        fileName: "",
        done: 0,
        total: 0,
        verifying: false,
        bytesPerSec: 0,
      });
      const imported = await api.modelImport(paths, onEvent("import"));
      setNotice(t("models.importDone", { count: imported.length }));
    });

  const remove = (m: ModelEntry) =>
    run(async () => {
      if (!(await confirmAction(t("models.deleteConfirm", { name: m.spec.displayName })))) return;
      await api.modelDelete(m.spec.id);
      await api.engineStatus().then(setEngine);
    });

  const openFolder = () =>
    run(async () => {
      await revealItemInDir(await api.modelsDir());
    });

  const busy = transfer !== null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="font-semibold text-2xl">{t("models.title")}</h2>
        <p className="text-muted-foreground">{t("models.desc")}</p>
      </div>

      {hardware && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Cpu className="size-5" aria-hidden />
              {t("hardware.title")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
              <dt className="text-muted-foreground">{t("hardware.ram")}</dt>
              <dd>{formatBytes(hardware.totalMemory, i18n.language)}</dd>
              <dt className="text-muted-foreground">{t("hardware.cpu")}</dt>
              <dd>
                {hardware.cpu} ({hardware.cpuCores})
              </dd>
            </dl>
            <p className="mt-3 font-medium text-sm">
              {t("hardware.recommend", { tier: t(`tier.${hardware.recommendedTier}`) })}
            </p>
          </CardContent>
        </Card>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertDescription>
            <p>{error.message}</p>
            {error.detail && <p className="font-mono text-xs opacity-80">{error.detail}</p>}
          </AlertDescription>
        </Alert>
      )}
      {notice && (
        <Alert>
          <Info />
          <AlertDescription>{notice}</AlertDescription>
        </Alert>
      )}

      {transfer && <TransferCard transfer={transfer} />}

      <div className="grid gap-4 md:grid-cols-2">
        {models.map((m) => (
          <ModelCard
            key={m.spec.id}
            model={m}
            recommended={hardware?.recommendedTier === m.spec.tier}
            lowMemory={hardware ? hardware.totalMemory < m.spec.minMemory * 0.9 : false}
            inUse={engine?.modelId === m.spec.id && engine.state !== "stopped"}
            busy={busy}
            onDownload={() => void download(m)}
            onDelete={() => void remove(m)}
          />
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Usb className="size-5" aria-hidden />
            {t("models.importTitle")}
          </CardTitle>
          <CardDescription>{t("models.importDesc")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void importFrom(false)}>
              <HardDrive />
              {t("models.importFiles")}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => void importFrom(true)}>
              <FolderOpen />
              {t("models.importFolder")}
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t pt-4">
            <Button variant="ghost" onClick={() => void openFolder()}>
              <FolderOpen />
              {t("models.openFolder")}
            </Button>
            <span className="text-muted-foreground text-sm">{t("models.openFolderDesc")}</span>
          </div>
        </CardContent>
      </Card>

      <EngineCard />
      <OnlineAiCard />
    </div>
  );
}

function TransferCard({ transfer }: { transfer: Transfer }) {
  const { t, i18n } = useTranslation();
  const pct = percent(transfer.done, transfer.total);
  const label = transfer.verifying
    ? t("models.transfer.verifying", { file: transfer.fileName })
    : t(transfer.kind === "download" ? "models.transfer.downloading" : "models.transfer.copying", {
        file: transfer.fileName,
      });
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-4 text-sm">
          <span className="truncate">{label}</span>
          <Button variant="outline" size="sm" onClick={() => void api.transferCancel()}>
            {t("common.cancel")}
          </Button>
        </div>
        <Progress value={transfer.verifying ? 100 : pct} label={label} />
        {transfer.total > 0 && !transfer.verifying && (
          <div className="flex justify-between text-muted-foreground text-xs">
            <span>
              {formatBytes(transfer.done, i18n.language)} /{" "}
              {formatBytes(transfer.total, i18n.language)} ({pct}%)
            </span>
            {transfer.bytesPerSec > 0 && (
              <span>
                {t("models.transfer.speed", {
                  speed: formatBytes(transfer.bytesPerSec, i18n.language),
                })}
              </span>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ModelCard(props: {
  model: ModelEntry;
  recommended: boolean;
  lowMemory: boolean;
  inUse: boolean;
  busy: boolean;
  onDownload: () => void;
  onDelete: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { model: m } = props;
  const partial = m.files.reduce((sum, f) => sum + (f.installed ? f.size : f.partialBytes), 0);
  const hasPartial = !m.installed && m.files.some((f) => f.partialBytes > 0 || f.installed);

  return (
    <Card className={props.recommended ? "ring-2 ring-primary/40" : undefined}>
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle>{t(`tier.${m.spec.tier}`)}</CardTitle>
          {props.recommended && <Badge>{t("models.recommended")}</Badge>}
          {m.installed ? (
            <Badge variant="success">
              <CheckCircle2 />
              {t("models.installed")}
            </Badge>
          ) : (
            <Badge variant="secondary">
              {hasPartial
                ? t("models.partial", { percent: percent(partial, m.totalSize) })
                : t("models.notInstalled")}
            </Badge>
          )}
          {props.inUse && <Badge variant="outline">{t("models.inUse")}</Badge>}
        </div>
        <CardDescription>{t(`tier.${m.spec.tier}Desc`)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Model</dt>
          <dd>{m.spec.displayName}</dd>
          <dt className="text-muted-foreground">{t("models.size")}</dt>
          <dd>{formatBytes(m.totalSize, i18n.language)}</dd>
          <dt className="text-muted-foreground">{t("models.license")}</dt>
          <dd>{m.spec.license}</dd>
        </dl>
        {props.lowMemory && (
          <p className="flex items-start gap-2 text-amber-700 text-sm dark:text-amber-400">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t("models.lowMemory")}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {!m.installed && (
            <Button disabled={props.busy} onClick={props.onDownload}>
              <Download />
              {hasPartial ? t("models.resume") : t("models.download")}
            </Button>
          )}
          {(m.installed || hasPartial) && (
            <Button variant="ghost" disabled={props.busy} onClick={props.onDelete}>
              <Trash2 />
              {t("models.delete")}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
