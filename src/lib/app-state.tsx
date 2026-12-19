import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, type EngineStatus, type HardwareInfo, type ModelEntry } from "@/lib/api";
import { inDesktop } from "@/lib/tauri";

type AppState = {
  hardware: HardwareInfo | null;
  models: ModelEntry[];
  engine: EngineStatus | null;
  engineAvailable: boolean;
  refreshModels: () => Promise<void>;
  refreshEngine: () => Promise<void>;
  setEngine: (s: EngineStatus) => void;
};

const Ctx = createContext<AppState | null>(null);

/** Shared desktop state: hardware, installed models and the AI engine. */
export function AppStateProvider({ children }: { children: ReactNode }) {
  const [hardware, setHardware] = useState<HardwareInfo | null>(null);
  const [models, setModels] = useState<ModelEntry[]>([]);
  const [engine, setEngine] = useState<EngineStatus | null>(null);
  const [engineAvailable, setEngineAvailable] = useState(false);

  const refreshModels = useCallback(async () => {
    if (inDesktop()) setModels(await api.modelsList());
  }, []);
  const refreshEngine = useCallback(async () => {
    if (inDesktop()) setEngine(await api.engineStatus());
  }, []);

  useEffect(() => {
    if (!inDesktop()) return;
    void api.hardwareInfo().then(setHardware);
    void api.engineAvailable().then(setEngineAvailable);
    void refreshModels();
    void refreshEngine();
  }, [refreshModels, refreshEngine]);

  // Keep memory usage and crash detection fresh while a model is loaded.
  useEffect(() => {
    if (!engine || engine.state === "stopped" || engine.state === "failed") return;
    const id = setInterval(() => void refreshEngine(), 3000);
    return () => clearInterval(id);
  }, [engine, refreshEngine]);

  return (
    <Ctx.Provider
      value={{
        hardware,
        models,
        engine,
        engineAvailable,
        refreshModels,
        refreshEngine,
        setEngine,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useAppState() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAppState must be used inside <AppStateProvider>");
  return ctx;
}
