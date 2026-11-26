import { RouteBadge } from "./RouteBadge.tsx";
import type { RoutingLogEntry, RoutingMode } from "../types/hybrid.ts";

interface RoutingLogProps {
  entries: RoutingLogEntry[];
  onClear: () => void;
}

const MODE_LABELS: Record<RoutingMode, string> = {
  auto: "Auto Hybrid",
  local: "Local Preferred",
  cloud: "Cloud Preferred",
};

export function RoutingLog({ entries, onClear }: RoutingLogProps) {
  return (
    <section
      aria-label="Routing and fallback log"
      className="bg-white border border-slate-200 rounded-xl flex flex-col"
    >
      <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
            Routing &amp; Fallback Log
          </h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
            {entries.length} {entries.length === 1 ? "run" : "runs"}
          </span>
        </div>

        {entries.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            Clear Log
          </button>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="px-5 py-5 text-xs text-slate-500">
          No inference runs yet. Each execution logs the Firebase InferenceMode, resolved path, fallback status, local PII redaction, and latency.
        </div>
      ) : (
        <div className="max-h-[240px] overflow-y-auto divide-y divide-slate-100">
          {entries.map((entry) => (
            <div
              key={entry.id}
              className="px-5 py-3 hover:bg-slate-50/70 transition-colors space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <RouteBadge status={entry.routeStatus} />
                  <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">
                    {entry.task === "quick_polish" ? "Quick Polish" : "Deep Critique"}
                  </span>
                  <span className="text-xs text-slate-500 whitespace-nowrap">
                    · {MODE_LABELS[entry.routingMode]} · {entry.engineLabel}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                    · {entry.firebaseInferenceMode}
                  </span>
                </div>

                <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                  {entry.redactedCount > 0 && (
                    <>
                      <span className="text-emerald-700 font-medium">
                        PII scrubbed: {entry.redactedCount}
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span>
                    Fallback: {entry.fallbackOccurred ? "Yes" : "No"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{entry.latencyMs} ms</span>
                  <span aria-hidden="true">·</span>
                  <span>{entry.timestamp}</span>
                </div>
              </div>

              <p className="text-xs text-slate-600 leading-relaxed">
                {entry.reason}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
