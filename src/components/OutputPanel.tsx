import { useState } from "react";
import {
  AlertCircle,
  ArrowUpLeft,
  Check,
  Copy,
  Download,
  Loader2,
  RotateCw,
} from "lucide-react";
import { MarkdownRenderer } from "./MarkdownRenderer.tsx";
import { RouteBadge } from "./RouteBadge.tsx";
import type {
  HybridInferenceResponse,
  RoutingMode,
  TaskType,
} from "../types/hybrid.ts";

interface OutputPanelProps {
  resultsByTask: Partial<Record<TaskType, HybridInferenceResponse>>;
  activeTaskTab: TaskType;
  onSelectTaskTab: (task: TaskType) => void;
  runningTask: TaskType | null;
  streamingText: string;
  routingMode: RoutingMode;
  error: string | null;
  onRetry: () => void;
  onApplyToEditor: (text: string) => void;
  onExportReport: () => void;
  hasAnyResult: boolean;
}

export function OutputPanel({
  resultsByTask,
  activeTaskTab,
  onSelectTaskTab,
  runningTask,
  streamingText,
  routingMode,
  error,
  onRetry,
  onApplyToEditor,
  onExportReport,
  hasAnyResult,
}: OutputPanelProps) {
  const [copied, setCopied] = useState(false);

  const activeResult = resultsByTask[activeTaskTab] ?? null;
  const isStreamingThisTab = runningTask === activeTaskTab;

  const handleCopy = async () => {
    if (!activeResult?.text) return;
    try {
      await navigator.clipboard.writeText(activeResult.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const modeLabel =
    routingMode === "auto"
      ? "Auto Hybrid"
      : routingMode === "local"
        ? "Local Preferred"
        : "Cloud Preferred";

  return (
    <section
      aria-label="Hybrid AI output"
      className="bg-white border border-slate-200 rounded-xl flex flex-col flex-1 min-h-[320px]"
    >
      {/* Header */}
      <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-wrap">
          <div
            role="tablist"
            aria-label="Output task view"
            className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg border border-slate-200/70"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTaskTab === "quick_polish"}
              onClick={() => onSelectTaskTab("quick_polish")}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTaskTab === "quick_polish"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Quick Polish
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTaskTab === "deep_critique"}
              onClick={() => onSelectTaskTab("deep_critique")}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                activeTaskTab === "deep_critique"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Deep Critique
            </button>
          </div>

          {isStreamingThisTab ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 whitespace-nowrap">
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span>Streaming ({modeLabel})...</span>
            </span>
          ) : (
            !error &&
            activeResult && (
              <div className="flex items-center gap-2 flex-wrap">
                <RouteBadge status={activeResult.routeStatus} />
                <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                  {activeResult.modelLabel} · {activeResult.latencyMs} ms
                </span>
              </div>
            )
          )}
        </div>

        {(activeResult || hasAnyResult) && !runningTask && (
          <div className="flex items-center gap-2">
            {activeResult && activeTaskTab === "quick_polish" && (
              <button
                type="button"
                onClick={() => onApplyToEditor(activeResult.text)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[32px] text-xs font-medium rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <ArrowUpLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Apply to Editor</span>
              </button>
            )}
            {activeResult && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[32px] text-xs font-medium rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            )}
            {hasAnyResult && (
              <button
                type="button"
                onClick={onExportReport}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[32px] text-xs font-medium rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Export .md</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 p-5 overflow-y-auto min-h-[240px]">
        {isStreamingThisTab && streamingText ? (
          <div aria-live="polite">
            <MarkdownRenderer content={streamingText} />
          </div>
        ) : isStreamingThisTab ? (
          <div className="space-y-4" aria-live="polite">
            <p className="text-xs font-medium text-slate-600">
              Routing {runningTask === "quick_polish" ? "Quick Polish" : "Deep Critique"} via{" "}
              {modeLabel}...
            </p>
            <div className="space-y-2.5 animate-pulse">
              <div className="h-4 bg-slate-200 rounded w-1/3" />
              <div className="h-3.5 bg-slate-100 rounded w-full" />
              <div className="h-3.5 bg-slate-100 rounded w-11/12" />
              <div className="h-3.5 bg-slate-100 rounded w-4/5" />
              <div className="h-4 bg-slate-200 rounded w-2/5 mt-4" />
              <div className="h-3.5 bg-slate-100 rounded w-full" />
              <div className="h-3.5 bg-slate-100 rounded w-5/6" />
            </div>
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-4 flex items-start justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-4 h-4 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <p className="text-xs font-semibold text-red-900">
                  Inference request failed
                </p>
                <p className="text-xs text-red-800 leading-relaxed">{error}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[32px] rounded-md bg-white border border-red-200 text-xs font-medium text-red-800 hover:bg-red-100/60 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Retry</span>
            </button>
          </div>
        ) : activeResult ? (
          <MarkdownRenderer content={activeResult.text} />
        ) : (
          <div className="h-full flex flex-col justify-center py-6 max-w-md">
            <h3 className="text-sm font-semibold text-slate-900 mb-1.5">
              {activeTaskTab === "quick_polish"
                ? "Ready for Quick Polish"
                : "Ready for Deep Critique"}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed mb-4">
              Select a sample preset or draft your technical spec on the left, then run either hybrid workflow:
            </p>
            <div className="space-y-2 text-xs text-slate-600">
              <p>
                <span className="font-semibold text-slate-900">Quick Polish</span> · Favors on-device
                inference (PREFER_ON_DEVICE) for fast structural edits, with automatic cloud fallback.
              </p>
              <p>
                <span className="font-semibold text-slate-900">Deep Critique</span> · Routes to cloud
                reasoning (ONLY_IN_CLOUD) for hackathon readiness, edge cases, and next steps.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
