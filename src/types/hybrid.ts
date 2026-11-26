export type RoutingMode = "auto" | "local" | "cloud";

export type TaskType = "quick_polish" | "deep_critique";

export type RouteBadgeStatus = "local" | "cloud" | "fallback";

export type LocalModelAvailability =
  | "available"
  | "downloadable"
  | "downloading"
  | "unavailable";

export interface EnvironmentCapabilities {
  localAvailability: LocalModelAvailability;
  localReason: string;
  firebaseConfigured: boolean;
  firebaseProjectId: string;
  firebaseCloudModel: string;
  serverCloudReady: boolean;
  serverCloudModel: string;
  isOnline: boolean;
}

export interface RoutingLogEntry {
  id: string;
  timestamp: string;
  task: TaskType;
  routingMode: RoutingMode;
  firebaseInferenceMode: string;
  routeStatus: RouteBadgeStatus;
  engineLabel: string;
  modelLabel: string;
  fallbackOccurred: boolean;
  redactedCount: number;
  reason: string;
  latencyMs: number;
}

export interface HybridInferenceResponse {
  text: string;
  routeStatus: RouteBadgeStatus;
  firebaseInferenceMode: string;
  engineLabel: string;
  modelLabel: string;
  fallbackOccurred: boolean;
  redactedCount: number;
  reason: string;
  latencyMs: number;
}
