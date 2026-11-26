import {
  getGenerativeModel,
  InferenceMode,
  InferenceSource,
} from "firebase/ai";
import {
  getBrowserLanguageModelProvider,
  getFirebaseAIInstance,
  getFirebaseEnvConfig,
  probeLocalOnDeviceCapability,
} from "../config/firebase.ts";
import { redactSensitiveDataLocally } from "./privacyGuard.ts";
import { buildSystemInstruction, buildUserPrompt } from "./prompts.ts";
import type {
  HybridInferenceResponse,
  RoutingMode,
  TaskType,
} from "../types/hybrid.ts";

export interface HybridInferenceOptions {
  redactForCloud?: boolean;
  onChunk?: (partialText: string) => void;
}

function resolveDesiredInferenceMode(
  task: TaskType,
  routingMode: RoutingMode,
): {
  firebaseMode: InferenceMode;
  firebaseModeLabel: string;
  favorsLocal: boolean;
  strategyNote: string;
} {
  if (routingMode === "local") {
    return {
      firebaseMode: InferenceMode.PREFER_ON_DEVICE,
      firebaseModeLabel: "PREFER_ON_DEVICE",
      favorsLocal: true,
      strategyNote:
        task === "deep_critique"
          ? "Local Preferred override selected for Deep Critique (falls back to cloud if unavailable)"
          : "Local Preferred mode prioritized on-device inference",
    };
  }

  if (routingMode === "cloud") {
    return {
      firebaseMode: InferenceMode.ONLY_IN_CLOUD,
      firebaseModeLabel: "ONLY_IN_CLOUD",
      favorsLocal: false,
      strategyNote: "Cloud Preferred mode routed directly to cloud inference",
    };
  }

  // Auto Hybrid mode
  if (task === "quick_polish") {
    return {
      firebaseMode: InferenceMode.PREFER_ON_DEVICE,
      firebaseModeLabel: "PREFER_ON_DEVICE",
      favorsLocal: true,
      strategyNote: "Auto Hybrid favored on-device inference for fast Quick Polish",
    };
  }

  return {
    firebaseMode: InferenceMode.ONLY_IN_CLOUD,
    firebaseModeLabel: "ONLY_IN_CLOUD",
    favorsLocal: false,
    strategyNote: "Auto Hybrid routed Deep Critique directly to cloud reasoning model",
  };
}

async function runServerCloudInferenceStream(
  spec: string,
  task: TaskType,
  onChunk?: (partialText: string) => void,
): Promise<{
  text: string;
  model: string;
  secondaryFallback: boolean;
  latencyMs: number;
}> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new Error(
      "Browser is offline and on-device Gemini Nano is unavailable. Reconnect to reach Cloud fallback.",
    );
  }

  const response = await fetch("/api/infer/stream", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ spec, task }),
  });

  if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    throw new Error(
      errPayload.error || `Cloud inference failed with HTTP ${response.status}`,
    );
  }

  if (!response.body) {
    // Fallback to standard JSON endpoint if stream body is unavailable
    const jsonRes = await fetch("/api/infer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ spec, task }),
    });
    const payload = (await jsonRes.json().catch(() => ({}))) as {
      text?: string;
      model?: string;
      secondaryFallback?: boolean;
      latencyMs?: number;
      error?: string;
    };
    if (!jsonRes.ok || !payload.text) {
      throw new Error(
        payload.error || `Cloud inference failed with HTTP ${jsonRes.status}`,
      );
    }
    onChunk?.(payload.text);
    return {
      text: payload.text,
      model: payload.model || "gemini-4-hydrogen",
      secondaryFallback: Boolean(payload.secondaryFallback),
      latencyMs: payload.latencyMs ?? 0,
    };
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let accumulated = "";
  let finalModel = "gemini-4-hydrogen";
  let secondaryFallback = false;
  let latencyMs = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;

      const event = JSON.parse(jsonStr) as {
        type?: "chunk" | "done" | "error";
        text?: string;
        model?: string;
        secondaryFallback?: boolean;
        latencyMs?: number;
        error?: string;
      };

      if (event.type === "chunk" && event.text) {
        accumulated += event.text;
        onChunk?.(accumulated);
      } else if (event.type === "done") {
        finalModel = event.model || finalModel;
        secondaryFallback = Boolean(event.secondaryFallback);
        latencyMs = event.latencyMs ?? latencyMs;
      } else if (event.type === "error") {
        throw new Error(event.error || "Cloud stream failed.");
      }
    }
  }

  const trimmed = accumulated.trim();
  if (!trimmed) {
    throw new Error("Cloud stream ended without generating output.");
  }

  return {
    text: trimmed,
    model: finalModel,
    secondaryFallback,
    latencyMs,
  };
}

async function runDirectBrowserOnDevice(
  spec: string,
  task: TaskType,
  onChunk?: (partialText: string) => void,
): Promise<string> {
  const provider = getBrowserLanguageModelProvider();
  if (!provider) {
    throw new Error("Browser Prompt API is not available.");
  }

  const systemPrompt = buildSystemInstruction(task);
  const prompt = buildUserPrompt(spec, task);
  const session = await provider.create({
    systemPrompt,
    initialPrompts: [
      {
        role: "system",
        content: [{ type: "text", value: systemPrompt }],
      },
    ],
  });

  try {
    if (typeof session.promptStreaming === "function") {
      const stream = session.promptStreaming(prompt);
      let accumulated = "";

      if (Symbol.asyncIterator in stream) {
        for await (const chunk of stream as AsyncIterable<string>) {
          // Chrome Prompt API may yield incremental deltas or cumulative chunks
          accumulated =
            chunk.startsWith(accumulated) && chunk.length >= accumulated.length
              ? chunk
              : accumulated + chunk;
          onChunk?.(accumulated);
        }
      } else {
        const reader = (stream as ReadableStream<string>).getReader();
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value) {
            accumulated =
              value.startsWith(accumulated) && value.length >= accumulated.length
                ? value
                : accumulated + value;
            onChunk?.(accumulated);
          }
        }
      }

      const trimmed = accumulated.trim();
      if (!trimmed) {
        throw new Error("On-device stream returned an empty response.");
      }
      return trimmed;
    }

    const output = await session.prompt(prompt);
    const trimmed = output.trim();
    if (!trimmed) {
      throw new Error("On-device model returned an empty response.");
    }
    onChunk?.(trimmed);
    return trimmed;
  } finally {
    session.destroy?.();
  }
}

export async function runHybridInference(
  spec: string,
  task: TaskType,
  routingMode: RoutingMode,
  options: HybridInferenceOptions = {},
): Promise<HybridInferenceResponse> {
  const trimmedSpec = spec.trim();
  if (!trimmedSpec) {
    throw new Error("Please enter or load a project pitch/spec first.");
  }

  const redactForCloud = options.redactForCloud ?? true;
  const onChunk = options.onChunk;
  const start = performance.now();
  const { firebaseMode, firebaseModeLabel, favorsLocal, strategyNote } =
    resolveDesiredInferenceMode(task, routingMode);
  const firebaseAI = getFirebaseAIInstance();
  const firebaseCfg = getFirebaseEnvConfig();

  const prepareCloudSpec = () => {
    if (!redactForCloud) {
      return { payload: trimmedSpec, redactedCount: 0, privacyNote: "" };
    }
    const scrub = redactSensitiveDataLocally(trimmedSpec);
    if (scrub.redactedCount === 0) {
      return { payload: trimmedSpec, redactedCount: 0, privacyNote: "" };
    }
    return {
      payload: scrub.sanitized,
      redactedCount: scrub.redactedCount,
      privacyNote: ` Redacted ${scrub.summary.join(", ")} locally before cloud transmission.`,
    };
  };

  // Path 1: Full Firebase AI Logic hybrid SDK when VITE_FIREBASE_* config is provided
  if (firebaseAI) {
    const systemInstruction = buildSystemInstruction(task);
    const localProbe = await probeLocalOnDeviceCapability();
    const willAttemptLocal =
      firebaseMode === InferenceMode.PREFER_ON_DEVICE &&
      localProbe.availability === "available";
    const cloudPrep = willAttemptLocal
      ? { payload: trimmedSpec, redactedCount: 0, privacyNote: "" }
      : prepareCloudSpec();
    const prompt = buildUserPrompt(cloudPrep.payload, task);

    try {
      const model = getGenerativeModel(firebaseAI, {
        mode: firebaseMode,
        inCloudParams: {
          model: firebaseCfg.cloudModel,
          systemInstruction,
        },
        onDeviceParams: {
          createOptions: {
            initialPrompts: [
              {
                role: "system",
                content: [{ type: "text", value: systemInstruction }],
              },
            ],
          },
        },
      });

      const streamResult = await model.generateContentStream(prompt);
      let accumulated = "";
      for await (const chunk of streamResult.stream) {
        const chunkText = chunk.text();
        if (chunkText) {
          accumulated += chunkText;
          onChunk?.(accumulated);
        }
      }

      const finalResponse = await streamResult.response;
      const text = (accumulated || finalResponse.text()).trim();
      const latencyMs = Math.round(performance.now() - start);
      const source = finalResponse.inferenceSource;

      if (source === InferenceSource.ON_DEVICE) {
        return {
          text,
          routeStatus: "local",
          firebaseInferenceMode: firebaseModeLabel,
          engineLabel: "Firebase AI Logic · On-Device",
          modelLabel: "Gemini Nano (Chrome Built-in)",
          fallbackOccurred: false,
          redactedCount: 0,
          reason: `${strategyNote}; streamed locally via InferenceSource.ON_DEVICE (zero network egress).`,
          latencyMs,
        };
      }

      const fallbackOccurred = favorsLocal;
      return {
        text,
        routeStatus: fallbackOccurred ? "fallback" : "cloud",
        firebaseInferenceMode: firebaseModeLabel,
        engineLabel: fallbackOccurred
          ? "Firebase AI Logic · Cloud Fallback"
          : "Firebase AI Logic · Cloud",
        modelLabel: firebaseCfg.cloudModel,
        fallbackOccurred,
        redactedCount: cloudPrep.redactedCount,
        reason: fallbackOccurred
          ? `${strategyNote}, but on-device model was unavailable/unready; Firebase AI Logic fell back to IN_CLOUD.${cloudPrep.privacyNote}`
          : `${strategyNote} via InferenceSource.IN_CLOUD.${cloudPrep.privacyNote}`,
        latencyMs,
      };
    } catch (firebaseErr) {
      const errMsg =
        firebaseErr instanceof Error ? firebaseErr.message : String(firebaseErr);
      const fallbackPrep = prepareCloudSpec();
      const cloudRes = await runServerCloudInferenceStream(
        fallbackPrep.payload,
        task,
        onChunk,
      );
      const latencyMs = Math.round(performance.now() - start);
      const secondaryNote = cloudRes.secondaryFallback
        ? ` Secondary cloud model (${cloudRes.model}) served request after primary demand spike.`
        : "";

      return {
        text: cloudRes.text,
        routeStatus: "fallback",
        firebaseInferenceMode: firebaseModeLabel,
        engineLabel: "Cloud Fallback (/api/infer)",
        modelLabel: cloudRes.model,
        fallbackOccurred: true,
        redactedCount: fallbackPrep.redactedCount,
        reason: `Firebase AI Logic call failed (${errMsg}); safely fell back to server Gemini endpoint.${secondaryNote}${fallbackPrep.privacyNote}`,
        latencyMs,
      };
    }
  }

  // Path 2: No VITE_FIREBASE_* config set -> probe real browser on-device Prompt API first when local is favored
  const localProbe = await probeLocalOnDeviceCapability();

  if (favorsLocal && localProbe.availability === "available") {
    try {
      const text = await runDirectBrowserOnDevice(trimmedSpec, task, onChunk);
      const latencyMs = Math.round(performance.now() - start);
      return {
        text,
        routeStatus: "local",
        firebaseInferenceMode: firebaseModeLabel,
        engineLabel: "On-Device Prompt API",
        modelLabel: "Gemini Nano (Browser)",
        fallbackOccurred: false,
        redactedCount: 0,
        reason: `${strategyNote}; streamed directly on-device via Chrome LanguageModel API (zero network egress).`,
        latencyMs,
      };
    } catch (localErr) {
      const localErrMsg =
        localErr instanceof Error ? localErr.message : String(localErr);
      const fallbackPrep = prepareCloudSpec();
      const cloudRes = await runServerCloudInferenceStream(
        fallbackPrep.payload,
        task,
        onChunk,
      );
      const latencyMs = Math.round(performance.now() - start);
      const secondaryNote = cloudRes.secondaryFallback
        ? ` Secondary cloud model (${cloudRes.model}) served request after primary demand spike.`
        : "";
      return {
        text: cloudRes.text,
        routeStatus: "fallback",
        firebaseInferenceMode: firebaseModeLabel,
        engineLabel: "Cloud Fallback (/api/infer)",
        modelLabel: cloudRes.model,
        fallbackOccurred: true,
        redactedCount: fallbackPrep.redactedCount,
        reason: `On-device execution threw (${localErrMsg}); safely fell back to server cloud model.${secondaryNote}${fallbackPrep.privacyNote}`,
        latencyMs,
      };
    }
  }

  // Path 3: Cloud execution via Express /api/infer/stream (@google/genai)
  const cloudPrep = prepareCloudSpec();
  const cloudRes = await runServerCloudInferenceStream(
    cloudPrep.payload,
    task,
    onChunk,
  );
  const latencyMs = Math.round(performance.now() - start);
  const secondaryNote = cloudRes.secondaryFallback
    ? ` Secondary cloud model (${cloudRes.model}) served request automatically after primary demand spike.`
    : "";

  if (favorsLocal) {
    return {
      text: cloudRes.text,
      routeStatus: "fallback",
      firebaseInferenceMode: firebaseModeLabel,
      engineLabel: "Cloud Fallback (/api/infer)",
      modelLabel: cloudRes.model,
      fallbackOccurred: true,
      redactedCount: cloudPrep.redactedCount,
      reason: `${strategyNote}, but ${localProbe.reason.toLowerCase()}; safely fell back to cloud inference.${secondaryNote}${cloudPrep.privacyNote}`,
      latencyMs,
    };
  }

  return {
    text: cloudRes.text,
    routeStatus: "cloud",
    firebaseInferenceMode: firebaseModeLabel,
    engineLabel: "Cloud Direct (/api/infer)",
    modelLabel: cloudRes.model,
    fallbackOccurred: false,
    redactedCount: cloudPrep.redactedCount,
    reason: `${strategyNote} (${localProbe.availability === "available" ? "local bypassed per policy" : "cloud path active"}).${secondaryNote}${cloudPrep.privacyNote}`,
    latencyMs,
  };
}
