import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DiagnosticsModal } from "./components/DiagnosticsModal.tsx";
import { Header } from "./components/Header.tsx";
import { OutputPanel } from "./components/OutputPanel.tsx";
import { RoutingLog } from "./components/RoutingLog.tsx";
import { SpecEditor } from "./components/SpecEditor.tsx";
import { probeEnvironmentCapabilities } from "./config/firebase.ts";
import { SPEC_PRESETS } from "./data/presets.ts";
import { runHybridInference } from "./services/hybridInference.ts";
import type {
  EnvironmentCapabilities,
  HybridInferenceResponse,
  RouteBadgeStatus,
  RoutingLogEntry,
  RoutingMode,
  TaskType,
} from "./types/hybrid.ts";

const STORAGE_KEYS = {
  spec: "specpulse_hybrid_v1_spec",
  mode: "specpulse_hybrid_v1_mode",
  redact: "specpulse_hybrid_v1_redact",
  results: "specpulse_hybrid_v1_results",
  logs: "specpulse_hybrid_v1_logs",
} as const;

function readStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function readStoredString(key: string, fallback: string): string {
  try {
    const raw = localStorage.getItem(key);
    return raw !== null ? raw : fallback;
  } catch {
    return fallback;
  }
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function App() {
  const [spec, setSpec] = useState<string>(() =>
    readStoredString(STORAGE_KEYS.spec, SPEC_PRESETS[0].content),
  );
  const [previousSpec, setPreviousSpec] = useState<string | null>(null);
  const [activePresetId, setActivePresetId] = useState<string | null>(() => {
    const saved = readStoredString(STORAGE_KEYS.spec, SPEC_PRESETS[0].content);
    return SPEC_PRESETS.find((p) => p.content === saved)?.id ?? null;
  });
  const [routingMode, setRoutingMode] = useState<RoutingMode>(() => {
    const saved = readStoredString(STORAGE_KEYS.mode, "auto");
    return saved === "auto" || saved === "local" || saved === "cloud"
      ? saved
      : "auto";
  });
  const [redactForCloud, setRedactForCloud] = useState<boolean>(() =>
    readStoredJson<boolean>(STORAGE_KEYS.redact, true),
  );
  const [resultsByTask, setResultsByTask] = useState<
    Partial<Record<TaskType, HybridInferenceResponse>>
  >(() =>
    readStoredJson<Partial<Record<TaskType, HybridInferenceResponse>>>(
      STORAGE_KEYS.results,
      {},
    ),
  );
  const [logs, setLogs] = useState<RoutingLogEntry[]>(() =>
    readStoredJson<RoutingLogEntry[]>(STORAGE_KEYS.logs, []),
  );

  const [capabilities, setCapabilities] =
    useState<EnvironmentCapabilities | null>(null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState<boolean>(false);

  const [runningTask, setRunningTask] = useState<TaskType | null>(null);
  const [streamingText, setStreamingText] = useState<string>("");
  const [activeTaskTab, setActiveTaskTab] = useState<TaskType>("quick_polish");
  const [lastTask, setLastTask] = useState<TaskType | null>(null);
  const [lastRunMode, setLastRunMode] = useState<RoutingMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const outputSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.spec, spec);
    } catch {
      // Ignore storage quota errors
    }
  }, [spec]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.mode, routingMode);
    } catch {
      // Ignore storage quota errors
    }
  }, [routingMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.redact, JSON.stringify(redactForCloud));
    } catch {
      // Ignore storage quota errors
    }
  }, [redactForCloud]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.results, JSON.stringify(resultsByTask));
    } catch {
      // Ignore storage quota errors
    }
  }, [resultsByTask]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.logs,
        JSON.stringify(logs.slice(0, 25)),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [logs]);

  const refreshCapabilities = useCallback(async () => {
    const caps = await probeEnvironmentCapabilities();
    setCapabilities(caps);
  }, []);

  useEffect(() => {
    let mounted = true;
    probeEnvironmentCapabilities().then((caps) => {
      if (mounted) {
        setCapabilities(caps);
      }
    });

    const handleConnectivityChange = () => {
      void refreshCapabilities();
    };
    window.addEventListener("online", handleConnectivityChange);
    window.addEventListener("offline", handleConnectivityChange);

    return () => {
      mounted = false;
      window.removeEventListener("online", handleConnectivityChange);
      window.removeEventListener("offline", handleConnectivityChange);
    };
  }, [refreshCapabilities]);

  const activeOutputResult = resultsByTask[activeTaskTab] ?? null;

  const activeRoute: RouteBadgeStatus = useMemo(() => {
    if (activeOutputResult && lastRunMode === routingMode) {
      return activeOutputResult.routeStatus;
    }
    if (routingMode === "cloud") {
      return "cloud";
    }
    if (capabilities?.localAvailability === "available") {
      return "local";
    }
    if (capabilities && routingMode === "local") {
      return "fallback";
    }
    return capabilities ? "fallback" : "cloud";
  }, [activeOutputResult, capabilities, lastRunMode, routingMode]);

  const handleChangeSpec = (value: string) => {
    setSpec(value);
    setPreviousSpec(null);
    const matchingPreset = SPEC_PRESETS.find((p) => p.content === value);
    setActivePresetId(matchingPreset ? matchingPreset.id : null);
  };

  const handleSelectPreset = (id: string) => {
    const preset = SPEC_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setSpec(preset.content);
    setPreviousSpec(null);
    setActivePresetId(preset.id);
    setError(null);
  };

  const handleRunTask = async (task: TaskType) => {
    if (!spec.trim() || runningTask !== null) return;

    const runStart = performance.now();
    setRunningTask(task);
    setStreamingText("");
    setActiveTaskTab(task);
    setLastTask(task);
    setLastRunMode(routingMode);
    setError(null);

    if (window.innerWidth < 1024) {
      outputSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }

    try {
      const response = await runHybridInference(spec, task, routingMode, {
        redactForCloud,
        onChunk: (partial) => setStreamingText(partial),
      });
      setResultsByTask((prev) => ({ ...prev, [task]: response }));

      const entry: RoutingLogEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: formatTime(new Date()),
        task,
        routingMode,
        firebaseInferenceMode: response.firebaseInferenceMode,
        routeStatus: response.routeStatus,
        engineLabel: response.engineLabel,
        modelLabel: response.modelLabel,
        fallbackOccurred: response.fallbackOccurred,
        redactedCount: response.redactedCount,
        reason: response.reason,
        latencyMs: response.latencyMs,
      };
      setLogs((prev) => [entry, ...prev].slice(0, 25));
    } catch (err) {
      const rawMessage =
        err instanceof Error
          ? err.message
          : "An unexpected error occurred during hybrid inference.";
      const message =
        rawMessage.includes("503") ||
        rawMessage.includes("UNAVAILABLE") ||
        rawMessage.includes("high demand")
          ? "Cloud Gemini models are temporarily experiencing high demand (503). Please click Retry in a few seconds."
          : rawMessage;
      const elapsedMs = Math.round(performance.now() - runStart);
      setError(message);

      const failEntry: RoutingLogEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: formatTime(new Date()),
        task,
        routingMode,
        firebaseInferenceMode:
          routingMode === "cloud" ||
          (routingMode === "auto" && task === "deep_critique")
            ? "ONLY_IN_CLOUD"
            : "PREFER_ON_DEVICE",
        routeStatus: "fallback",
        engineLabel: "Inference Error",
        modelLabel: "Unavailable",
        fallbackOccurred: true,
        redactedCount: 0,
        reason: message,
        latencyMs: elapsedMs,
      };
      setLogs((prev) => [failEntry, ...prev].slice(0, 25));
    } finally {
      setRunningTask(null);
      setStreamingText("");
    }
  };

  const handleRetry = () => {
    if (lastTask) {
      void handleRunTask(lastTask);
    }
  };

  const handleApplyToEditor = (text: string) => {
    setPreviousSpec(spec);
    setSpec(text);
    setActivePresetId(null);
  };

  const handleUndoApply = () => {
    if (previousSpec === null) return;
    setSpec(previousSpec);
    const matchingPreset = SPEC_PRESETS.find((p) => p.content === previousSpec);
    setActivePresetId(matchingPreset ? matchingPreset.id : null);
    setPreviousSpec(null);
  };

  const handleExportReport = () => {
    const sections: string[] = [
      "# SpecPulse Hybrid — #BuildHybridAI 2026 Export",
      "",
      `Generated: ${new Date().toISOString()}`,
      "",
      "## Original Draft Spec",
      "",
      spec.trim(),
    ];

    if (resultsByTask.quick_polish) {
      sections.push(
        "",
        "## Quick Polish Output",
        `Route: ${resultsByTask.quick_polish.routeStatus.toUpperCase()} (${resultsByTask.quick_polish.engineLabel} · ${resultsByTask.quick_polish.modelLabel} · ${resultsByTask.quick_polish.latencyMs} ms)`,
        "",
        resultsByTask.quick_polish.text,
      );
    }

    if (resultsByTask.deep_critique) {
      sections.push(
        "",
        "## Deep Critique Output",
        `Route: ${resultsByTask.deep_critique.routeStatus.toUpperCase()} (${resultsByTask.deep_critique.engineLabel} · ${resultsByTask.deep_critique.modelLabel} · ${resultsByTask.deep_critique.latencyMs} ms)`,
        "",
        resultsByTask.deep_critique.text,
      );
    }

    if (logs.length > 0) {
      sections.push("", "## Routing & Fallback Audit Log", "");
      for (const entry of logs) {
        sections.push(
          `- [${entry.timestamp}] **${entry.task}** | Mode: ${entry.routingMode} (${entry.firebaseInferenceMode}) | Route: ${entry.routeStatus} | Fallback: ${entry.fallbackOccurred ? "Yes" : "No"} | Latency: ${entry.latencyMs} ms — ${entry.reason}`,
        );
      }
    }

    const blob = new Blob([sections.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "specpulse-hybrid-report.md";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const hasAnyResult = Boolean(
    resultsByTask.quick_polish || resultsByTask.deep_critique,
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <Header
        activeRoute={activeRoute}
        routingMode={routingMode}
        onRoutingModeChange={setRoutingMode}
        isRunning={runningTask !== null}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-6 flex flex-col">
            <SpecEditor
              spec={spec}
              onChangeSpec={handleChangeSpec}
              previousSpec={previousSpec}
              onUndoApply={handleUndoApply}
              activePresetId={activePresetId}
              onSelectPreset={handleSelectPreset}
              onRunTask={handleRunTask}
              runningTask={runningTask}
              routingMode={routingMode}
              capabilities={capabilities}
              redactForCloud={redactForCloud}
              onToggleRedactForCloud={setRedactForCloud}
              onOpenDiagnostics={() => setDiagnosticsOpen(true)}
            />
          </div>

          <div
            ref={outputSectionRef}
            className="lg:col-span-6 flex flex-col gap-5 lg:h-[calc(100vh-7.5rem)]"
          >
            <OutputPanel
              resultsByTask={resultsByTask}
              activeTaskTab={activeTaskTab}
              onSelectTaskTab={(tab) => {
                setActiveTaskTab(tab);
                setError(null);
              }}
              runningTask={runningTask}
              streamingText={streamingText}
              routingMode={routingMode}
              error={error}
              onRetry={handleRetry}
              onApplyToEditor={handleApplyToEditor}
              onExportReport={handleExportReport}
              hasAnyResult={hasAnyResult}
            />

            <RoutingLog entries={logs} onClear={() => setLogs([])} />
          </div>
        </div>
      </main>

      <DiagnosticsModal
        open={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
        capabilities={capabilities}
        onRefresh={refreshCapabilities}
      />
    </div>
  );
}
