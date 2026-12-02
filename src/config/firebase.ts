import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getAI, GoogleAIBackend, type AI } from "firebase/ai";
import type {
  EnvironmentCapabilities,
  LocalModelAvailability,
} from "../types/hybrid.ts";

interface DownloadProgressEvent {
  loaded?: number;
}

interface LanguageModelMonitor {
  addEventListener: (
    eventType: "downloadprogress",
    listener: (e: DownloadProgressEvent) => void,
  ) => void;
}

interface BrowserLanguageModelSession {
  prompt(input: string): Promise<string>;
  promptStreaming?: (input: string) => ReadableStream<string> | AsyncIterable<string>;
  destroy?: () => void;
}

export interface BrowserLanguageModelAPI {
  availability?: (options?: Record<string, unknown>) => Promise<string>;
  capabilities?: () => Promise<{ available?: string }>;
  create(options?: {
    systemPrompt?: string;
    initialPrompts?: Array<{
      role: "system" | "user" | "assistant";
      content: string | Array<{ type: "text"; value: string }>;
    }>;
    monitor?: (monitor: LanguageModelMonitor) => void;
  }): Promise<BrowserLanguageModelSession>;
}

const DEFAULT_FIREBASE_CLOUD_MODEL = "gemini-3.5-flash-lite";

export function getFirebaseEnvConfig() {
  const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim() || "";
  const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || "";
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || "";
  const storageBucket = import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() || "";
  const messagingSenderId =
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || "";
  const appId = import.meta.env.VITE_FIREBASE_APP_ID?.trim() || "";
  const cloudModel =
    import.meta.env.VITE_FIREBASE_CLOUD_MODEL?.trim() || DEFAULT_FIREBASE_CLOUD_MODEL;

  return {
    apiKey,
    authDomain,
    projectId,
    storageBucket,
    messagingSenderId,
    appId,
    cloudModel,
  };
}

export function isFirebaseConfigured(): boolean {
  const cfg = getFirebaseEnvConfig();
  return Boolean(cfg.apiKey && cfg.projectId && cfg.appId);
}

let cachedApp: FirebaseApp | null = null;
let cachedAI: AI | null = null;

export function getFirebaseAIInstance(): AI | null {
  if (!isFirebaseConfigured()) {
    return null;
  }

  if (cachedAI) {
    return cachedAI;
  }

  const cfg = getFirebaseEnvConfig();
  const existingApps = getApps();
  cachedApp =
    existingApps.length > 0
      ? existingApps[0]
      : initializeApp({
          apiKey: cfg.apiKey,
          authDomain: cfg.authDomain || undefined,
          projectId: cfg.projectId,
          storageBucket: cfg.storageBucket || undefined,
          messagingSenderId: cfg.messagingSenderId || undefined,
          appId: cfg.appId,
        });

  cachedAI = getAI(cachedApp, { backend: new GoogleAIBackend() });
  return cachedAI;
}

export function getBrowserLanguageModelProvider(): BrowserLanguageModelAPI | null {
  const g = globalThis as unknown as {
    LanguageModel?: BrowserLanguageModelAPI;
    ai?: { languageModel?: BrowserLanguageModelAPI };
  };
  if (g.LanguageModel && typeof g.LanguageModel.create === "function") {
    return g.LanguageModel;
  }
  if (g.ai?.languageModel && typeof g.ai.languageModel.create === "function") {
    return g.ai.languageModel;
  }
  return null;
}

export async function probeLocalOnDeviceCapability(): Promise<{
  availability: LocalModelAvailability;
  reason: string;
}> {
  const provider = getBrowserLanguageModelProvider();
  if (!provider) {
    return {
      availability: "unavailable",
      reason: "Browser Prompt API (LanguageModel / Gemini Nano) not exposed in this environment",
    };
  }

  try {
    if (typeof provider.availability === "function") {
      const status = await provider.availability();
      if (status === "available" || status === "readily") {
        return {
          availability: "available",
          reason: "On-device Gemini Nano ready in browser",
        };
      }
      if (status === "downloadable" || status === "after-download") {
        return {
          availability: "downloadable",
          reason: "On-device Gemini Nano supported (requires model download)",
        };
      }
      if (status === "downloading") {
        return {
          availability: "downloading",
          reason: "On-device Gemini Nano model download in progress",
        };
      }
      return {
        availability: "unavailable",
        reason: `Browser reported on-device status: ${status}`,
      };
    }

    if (typeof provider.capabilities === "function") {
      const caps = await provider.capabilities();
      const status = caps?.available || "no";
      if (status === "readily" || status === "available") {
        return {
          availability: "available",
          reason: "On-device Gemini Nano ready in browser",
        };
      }
      if (status === "after-download" || status === "downloadable") {
        return {
          availability: "downloadable",
          reason: "On-device Gemini Nano supported (requires model download)",
        };
      }
      return {
        availability: "unavailable",
        reason: `Browser capabilities status: ${status}`,
      };
    }

    return {
      availability: "available",
      reason: "Browser Prompt API detected",
    };
  } catch (err) {
    return {
      availability: "unavailable",
      reason:
        err instanceof Error
          ? `On-device probe failed: ${err.message}`
          : "On-device probe failed in this browser",
    };
  }
}

export async function triggerLocalModelDownload(
  onProgress: (percent: number) => void,
): Promise<LocalModelAvailability> {
  const provider = getBrowserLanguageModelProvider();
  if (!provider) {
    throw new Error("Chrome Prompt API is not available in this browser.");
  }

  const session = await provider.create({
    monitor(monitor) {
      monitor.addEventListener("downloadprogress", (e) => {
        if (typeof e.loaded === "number") {
          onProgress(Math.min(100, Math.max(0, Math.round(e.loaded * 100))));
        }
      });
    },
  });
  session.destroy?.();

  const updated = await probeLocalOnDeviceCapability();
  return updated.availability;
}

export async function probeEnvironmentCapabilities(): Promise<EnvironmentCapabilities> {
  const cfg = getFirebaseEnvConfig();
  const isOnline = typeof navigator !== "undefined" ? navigator.onLine : true;

  const [localProbe, healthRes] = await Promise.all([
    probeLocalOnDeviceCapability(),
    isOnline
      ? fetch("/api/health")
          .then(async (res) => {
            if (!res.ok) return { cloudFallbackReady: false, model: "gemini-4-hydrogen" };
            return (await res.json()) as { cloudFallbackReady: boolean; model?: string };
          })
          .catch(() => ({ cloudFallbackReady: false, model: "gemini-4-hydrogen" }))
      : Promise.resolve({ cloudFallbackReady: false, model: "gemini-4-hydrogen" }),
  ]);

  return {
    localAvailability: localProbe.availability,
    localReason: localProbe.reason,
    firebaseConfigured: isFirebaseConfigured(),
    firebaseProjectId: cfg.projectId,
    firebaseCloudModel: cfg.cloudModel,
    serverCloudReady: Boolean(healthRes.cloudFallbackReady),
    serverCloudModel: healthRes.model || "gemini-4-hydrogen",
    isOnline,
  };
}
