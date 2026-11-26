import { RouteBadge } from "./RouteBadge.tsx";
import type { RouteBadgeStatus, RoutingMode } from "../types/hybrid.ts";

interface HeaderProps {
  activeRoute: RouteBadgeStatus;
  routingMode: RoutingMode;
  onRoutingModeChange: (mode: RoutingMode) => void;
  isRunning: boolean;
}

const ROUTING_MODES: Array<{ value: RoutingMode; label: string }> = [
  { value: "auto", label: "Auto Hybrid" },
  { value: "local", label: "Local Preferred" },
  { value: "cloud", label: "Cloud Preferred" },
];

export function Header({
  activeRoute,
  routingMode,
  onRoutingModeChange,
  isRunning,
}: HeaderProps) {
  return (
    <header className="bg-white border-b border-slate-200">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 min-h-16 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <h1 className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            SpecPulse Hybrid
          </h1>
          <RouteBadge status={activeRoute} prefix="Route" />
        </div>

        <div
          role="radiogroup"
          aria-label="Hybrid routing mode"
          className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200/70"
        >
          {ROUTING_MODES.map((mode) => {
            const selected = routingMode === mode.value;
            return (
              <button
                key={mode.value}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={isRunning}
                onClick={() => onRoutingModeChange(mode.value)}
                className={`px-2.5 sm:px-3 py-1.5 min-h-[34px] text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  selected
                    ? "bg-white text-slate-900 shadow-xs border border-slate-200/80"
                    : "text-slate-600 hover:text-slate-900 disabled:opacity-50"
                }`}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
