/** Typed wrappers around the Rust commands in src-tauri/src/lib.rs. */
import { Channel, invoke } from "@tauri-apps/api/core";

export type Tier = "ringan" | "standar";
export type FileRole = "model" | "mmproj";

export type HardwareInfo = {
  os: string;
  osVersion: string;
  arch: string;
  cpu: string;
  cpuCores: number;
  totalMemory: number;
  availableMemory: number;
  recommendedTier: Tier;
};

export type ModelSpec = {
  id: string;
  tier: Tier;
  displayName: string;
  license: string;
  sourceUrl: string;
  minMemory: number;
  contextSize: number;
};

export type FileStatus = {
  fileName: string;
  role: FileRole;
  size: number;
  installed: boolean;
  partialBytes: number;
};

export type ModelEntry = {
  spec: ModelSpec;
  totalSize: number;
  installed: boolean;
  files: FileStatus[];
};

export type TransferEvent =
  | { event: "progress"; fileName: string; doneBytes: number; totalBytes: number }
  | { event: "verifying"; fileName: string }
  | { event: "fileDone"; modelId: string; fileName: string };

export type ImportedFile = { modelId: string; fileName: string };

export type EngineState = "stopped" | "starting" | "ready" | "failed";

export type Accelerator = {
  backend: string | null;
  device: string | null;
  memoryMib: number | null;
};

/** Where the model runs: auto = GPU if it computes correctly, else CPU. */
export type AcceleratorMode = "auto" | "gpu" | "cpu";

/** Result of checking that the GPU gives correct answers (see src-tauri/src/engine.rs). */
export type GpuCheck = "passed" | "failed" | "fellBack" | "knownBroken";

export type EngineStatus = {
  state: EngineState;
  modelId: string | null;
  loadMs: number | null;
  /** Estimated memory the loaded model takes. */
  memoryBytes: number | null;
  /** The GPU found on this computer, used or not. */
  accelerator: Accelerator;
  mode: AcceleratorMode;
  onGpu: boolean;
  gpuCheck: GpuCheck | null;
  error: string | null;
};

export type ChatContentPart =
  { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };

export type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string | ChatContentPart[];
};

export type ChatRequest = {
  messages: ChatMessage[];
  jsonSchema?: object;
  maxTokens?: number;
  temperature?: number;
  seed?: number;
  /** Reuse the cached prompt prefix (default true). */
  cachePrompt?: boolean;
};

export type Timings = {
  promptTokens: number | null;
  promptMs: number | null;
  promptPerSecond: number | null;
  predictedTokens: number | null;
  predictedMs: number | null;
  predictedPerSecond: number | null;
};

export type ChatResult = {
  content: string;
  finishReason: string | null;
  timings: Timings;
  wallMs: number;
};

/** Shape of errors thrown by commands (see src-tauri/src/error.rs). */
export type AppError = { kind: string; message: string };

export function isAppError(e: unknown): e is AppError {
  return typeof e === "object" && e !== null && "kind" in e && "message" in e;
}

function channel<T>(onEvent?: (e: T) => void): Channel<T> {
  const ch = new Channel<T>();
  if (onEvent) ch.onmessage = onEvent;
  return ch;
}

export const api = {
  hardwareInfo: () => invoke<HardwareInfo>("hardware_info"),

  modelsList: () => invoke<ModelEntry[]>("models_list"),
  modelsDir: () => invoke<string>("models_dir"),
  modelDownload: (id: string, onEvent: (e: TransferEvent) => void) =>
    invoke<ModelEntry>("model_download", { id, onEvent: channel(onEvent) }),
  modelImport: (paths: string[], onEvent: (e: TransferEvent) => void) =>
    invoke<ImportedFile[]>("model_import", { paths, onEvent: channel(onEvent) }),
  modelDelete: (id: string) => invoke<void>("model_delete", { id }),
  transferCancel: () => invoke<void>("transfer_cancel"),

  engineAvailable: () => invoke<boolean>("engine_available"),
  engineStart: (id: string, mode: AcceleratorMode) =>
    invoke<EngineStatus>("engine_start", { id, mode }),
  engineStop: () => invoke<EngineStatus>("engine_stop"),
  engineStatus: () => invoke<EngineStatus>("engine_status"),
  engineLog: () => invoke<string[]>("engine_log"),

  chat: (request: ChatRequest, onDelta?: (text: string) => void) =>
    invoke<ChatResult>("llm_chat", {
      request,
      onEvent: channel<{ event: "delta"; text: string }>((e) => onDelta?.(e.text)),
    }),
  chatCancel: () => invoke<void>("llm_cancel"),

  documentText: (path: string) => invoke<string>("document_text", { path }),
  rubricsList: <T>() => invoke<T[]>("rubrics_list"),
  rubricSave: <T>(rubric: T) => invoke<T>("rubric_save", { rubric }),
  rubricDelete: (id: string) => invoke<void>("rubric_delete", { id }),
  tasksList: <T>() => invoke<T[]>("tasks_list"),
  taskSave: <T>(task: T) => invoke<T>("task_save", { task }),
  taskDelete: (id: string) => invoke<void>("task_delete", { id }),
  classesList: <T>() => invoke<T[]>("classes_list"),
  classSave: <T>(cls: T) => invoke<T>("class_save", { class: cls }),
  classDelete: (id: string) => invoke<void>("class_delete", { id }),
  sheetRows: (path: string) => invoke<SheetRows[]>("sheet_rows", { path }),
  keepAwake: (on: boolean) => invoke<boolean>("keep_awake", { on }),
  exportXlsx: (path: string, sheets: ExportSheet[]) =>
    invoke<void>("export_xlsx", { path, sheets }),
  /** Bytes go raw, not as a JSON array of numbers; the path in a header. */
  savePdf: (path: string, bytes: Uint8Array) =>
    invoke<void>("save_pdf", bytes, { headers: { "x-path": encodeURIComponent(path) } }),
  /** One page (a JPEG) of a student's handwritten answer, kept with the task. */
  pageSave: (taskId: string, pageId: string, jpeg: Uint8Array) =>
    invoke<void>("page_save", jpeg, { headers: { "x-task": taskId, "x-page": pageId } }),
  pageLoad: (taskId: string, pageId: string) =>
    invoke<ArrayBuffer>("page_load", { taskId, pageId }),
  /** Removes a task's pages that no student uses; returns how many. */
  pagesPrune: (taskId: string, keep: string[]) => invoke<number>("pages_prune", { taskId, keep }),
  /** Bytes of a photo or PDF the teacher picked. */
  pickedFile: (path: string) => invoke<ArrayBuffer>("picked_file", { path }),
};

export type ExportSheet = {
  name: string;
  columns: { header: string; width?: number }[];
  rows: (string | number | null)[][];
};

/** Rows of one sheet of a spreadsheet or CSV file, as text cells. */
export type SheetRows = { name: string; rows: string[][] };
