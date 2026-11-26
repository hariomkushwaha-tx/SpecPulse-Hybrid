import { ArrowRightLeft, Cloud, Cpu } from "lucide-react";
import type { RouteBadgeStatus } from "../types/hybrid.ts";

interface RouteBadgeProps {
  status: RouteBadgeStatus;
  prefix?: string;
}

const ROUTE_CONFIG: Record<
  RouteBadgeStatus,
  {
    label: string;
    className: string;
    Icon: typeof Cpu;
  }
> = {
  local: {
    label: "Local",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
    Icon: Cpu,
  },
  cloud: {
    label: "Cloud",
    className: "bg-blue-50 text-blue-700 border-blue-200",
    Icon: Cloud,
  },
  fallback: {
    label: "Fallback",
    className: "bg-amber-50 text-amber-800 border-amber-200",
    Icon: ArrowRightLeft,
  },
};

export function RouteBadge({ status, prefix }: RouteBadgeProps) {
  const { label, className, Icon } = ROUTE_CONFIG[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${className}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{prefix ? `${prefix}: ${label}` : label}</span>
    </span>
  );
}
