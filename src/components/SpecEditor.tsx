import { useMemo } from "react";
import {
  Compass,
  Loader2,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { SPEC_PRESETS } from "../data/presets.ts";
import { redactSensitiveDataLocally } from "../services/privacyGuard.ts";
import type {
  EnvironmentCapabilities,
  RoutingMode,
  TaskType,
} from "../types/hybrid.ts";

interface SpecEditorProps {
  spec: string;
  onChangeSpec: (value: string) => void;
  previousSpec: string | null;
  onUndoApply: () => void;
  activePresetId: string | null;
  onSelectPreset: (id: string) => void;
  onRunTask: (task: TaskType) => void;
  runningTask: TaskType | null;
  routingMode: RoutingMode;
  capabilities: EnvironmentCapabilities | null;
  redactForCloud: boolean;
  onToggleRedactForCloud: (value: boolean) => void;
  onOpenDiagnostics: () => void;
}

export function SpecEditor({
  spec,
  onChangeSpec,
  previousSpec,
  onUndoApply,
  activePresetId,
  onSelectPreset,
  onRunTask,
  runningTask,
  routingMode,
  capabilities,
  redactForCloud,
  onToggleRedactForCloud,
  onOpenDiagnostics,
}: SpecEditorProps) {
  const trimmed = spec.trim();
  const wordCount = trimmed ? trimmed.split(/\s+/).length : 0;
  const charCount = spec.length;
  const isRunning = runningTask !== null;
  const canRun = trimmed.length > 0 && !isRunning;

  const piiPreview = useMemo(() => redactSensitiveDataLocally(spec), [spec]);

  const localStatusText = !capabilities
    ? "Probing on-device model..."
    : capabilities.localAvailability === "available"
      ? "On-device Nano: Ready"
      : capabilities.localAvailability === "downloadable"
        ? "On-device Nano: Downloadable"
        : "On-device Nano: Unavailable";

  const cloudStatusText = !capabilities
    ? "Checking cloud path"
    : !capabilities.isOnline
      ? "Network: Offline"
      : capabilities.firebaseConfigured
        ? `Firebase AI Logic: Ready (${capabilities.firebaseCloudModel})`
        : capabilities.serverCloudReady
          ? `Cloud Fallback: Ready (${capabilities.serverCloudModel})`
          : "Cloud: Key required";

  const quickPolishHint =
    routingMode === "cloud" ? "Cloud" : "Local-first";
  const deepCritiqueHint =
    routingMode === "local" ? "Local-first" : "Cloud";

  return (
    <section
      aria-label="Project pitch and spec editor"
      className="bg-white border border-slate-200 rounded-xl flex flex-col min-h-[440px] lg:h-[calc(100vh-7.5rem)]"
    >
      {/* Top toolbar */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-baseline justify-between w-full sm:w-auto gap-2.5 min-w-0">
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
              Project Pitch &amp; Spec
            </h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
              {wordCount} words · {charCount} chars
            </span>
          </div>
          {spec.length > 0 && (
            <button
              type="button"
              disabled={isRunning}
              onClick={() => onChangeSpec("")}
              className="sm:hidden px-2 py-1 text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <span className="text-xs text-slate-500 whitespace-nowrap">
            Presets:
          </span>
          {SPEC_PRESETS.map((preset) => {
            const isActive = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={isRunning}
                onClick={() => onSelectPreset(preset.id)}
                title={preset.summary}
                className={`px-3 py-1.5 min-h-[32px] text-xs font-medium rounded-md border transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  isActive
                    ? "bg-slate-900 text-white border-slate-900"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
          {previousSpec !== null && (
            <button
              type="button"
              disabled={isRunning}
              onClick={onUndoApply}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[32px] text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100/70 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Undo Apply</span>
            </button>
          )}
          {spec.length > 0 && (
            <button
              type="button"
              disabled={isRunning}
              onClick={() => onChangeSpec("")}
              className="hidden sm:inline-flex px-2 py-1.5 min-h-[32px] text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Editor area */}
      <div className="flex-1 p-4 sm:p-5 flex flex-col min-h-0">
        <label htmlFor="spec-editor-input" className="sr-only">
          Project pitch or technical specification
        </label>
        <textarea
          id="spec-editor-input"
          value={spec}
          onChange={(e) => onChangeSpec(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canRun) {
              e.preventDefault();
              onRunTask("quick_polish");
            }
          }}
          placeholder="Draft your hackathon project pitch, architecture notes, and hybrid AI constraints here — or load one of the presets above to test routing immediately."
          className="w-full flex-1 min-h-[220px] sm:min-h-[300px] resize-none bg-slate-50/70 border border-slate-200 rounded-lg p-3.5 sm:p-4 text-sm font-mono leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-blue-600/15 focus:border-blue-600 transition-colors"
        />
      </div>

      {/* Action footer */}
      <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 bg-slate-50/60 rounded-b-xl space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="text-xs text-slate-500 flex items-center gap-2 flex-wrap">
            <span>{localStatusText}</span>
            <span aria-hidden="true">·</span>
            <span>{cloudStatusText}</span>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto flex-wrap">
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none whitespace-nowrap">
              <input
                type="checkbox"
                checked={redactForCloud}
                onChange={(e) => onToggleRedactForCloud(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <ShieldCheck className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
              <span>Redact PII before Cloud</span>
              {redactForCloud && piiPreview.redactedCount > 0 && (
                <span className="font-mono text-[11px] text-emerald-700 tabular-nums">
                  ({piiPreview.redactedCount} detected)
                </span>
              )}
            </label>

            <button
              type="button"
              onClick={onOpenDiagnostics}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[28px] rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Diagnostics</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          <span className="text-[11px] text-slate-400 font-mono hidden sm:inline">
            Ctrl/Cmd + Enter for Quick Polish
          </span>

          <div className="grid grid-cols-1 sm:flex sm:items-center gap-2.5 sm:ml-auto w-full sm:w-auto">
            <button
              type="button"
              disabled={!canRun}
              onClick={() => onRunTask("quick_polish")}
              className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-[40px] rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              {runningTask === "quick_polish" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>Quick Polish</span>
              <span className="text-blue-100 font-normal">({quickPolishHint})</span>
            </button>

            <button
              type="button"
              disabled={!canRun}
              onClick={() => onRunTask("deep_critique")}
              className="inline-flex items-center justify-center gap-2 w-full sm:w-auto px-4 py-2.5 sm:py-2 min-h-[42px] sm:min-h-[40px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
            >
              {runningTask === "deep_critique" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              ) : (
                <Compass className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>Deep Critique</span>
              <span className="text-slate-500 font-normal">({deepCritiqueHint})</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
