import type { IncomingMessage } from "node:http";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

export const PRIMARY_CLOUD_MODEL = "gemini-4-hydrogen";
export const SECONDARY_CLOUD_MODEL = "gemini-3.1-flash-lite";
export const TERTIARY_CLOUD_MODEL = "gemini-3.5-flash-lite";

export type TaskType = "quick_polish" | "deep_critique";

export interface InferRequestBody {
  spec?: unknown;
  task?: unknown;
}

export function getSystemInstruction(task: TaskType): string {
  if (task === "quick_polish") {
    return [
      "You are a concise technical editor for hackathon engineering specs.",
      "Rewrite and tighten the user's draft project pitch/spec into crisp, high-signal markdown.",
      "Rules:",
      "- Keep total output under 260 words.",
      "- Use these exact sections: ### Elevator Pitch, ### Core Architecture, ### Hybrid AI Flow, ### Key Deliverables.",
      "- Use tight bullet points with concrete verbs and zero marketing fluff.",
      "- Preserve the author's original technical stack and core idea.",
    ].join("\n");
  }

  return [
    "You are a principal systems architect and #BuildHybridAI 2026 hackathon judge.",
    "Conduct a rigorous technical critique of the user's project pitch/spec.",
    "Rules:",
    "- Use these exact sections:",
    "  ### Readiness Verdict",
    "  ### Architecture & Hybrid Routing Analysis",
    "  ### Critical Edge Cases & Failure Modes",
    "  ### Prioritized Next Steps",
    "- Be concrete, candid, and specific to hybrid on-device vs. cloud AI constraints (latency, offline fallback, model size, prompt budgets, privacy boundaries, demo reliability).",
    "- Keep bullets actionable and engineering-focused.",
  ].join("\n");
}

export function createGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({ apiKey });
}

function isTransientError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    message.includes("429") ||
    message.includes("503") ||
    message.includes("500") ||
    message.includes("502") ||
    message.includes("RESOURCE_EXHAUSTED") ||
    message.includes("UNAVAILABLE") ||
    message.includes("high demand")
  );
}

function isModelUnavailableError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return (
    message.includes("404") ||
    message.includes("NOT_FOUND") ||
    message.includes("no longer available") ||
    message.includes("is not found")
  );
}

function buildModelConfig(model: string, task: TaskType) {
  const systemInstruction = getSystemInstruction(task);
  if (model === PRIMARY_CLOUD_MODEL) {
    return {
      systemInstruction,
      thinkingConfig: {
        thinkingLevel:
          task === "quick_polish" ? ThinkingLevel.LOW : ThinkingLevel.HIGH,
      },
    };
  }
  return {
    systemInstruction,
  };
}

export async function generateWithFallback(
  ai: GoogleGenAI,
  spec: string,
  task: TaskType,
): Promise<{ text: string; model: string; secondaryFallback: boolean }> {
  const candidates = [
    PRIMARY_CLOUD_MODEL,
    SECONDARY_CLOUD_MODEL,
    TERTIARY_CLOUD_MODEL,
  ];
  let lastError: unknown;
  let lastTransientError: unknown;

  for (let idx = 0; idx < candidates.length; idx++) {
    const model = candidates[idx];
    const maxAttempts = 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: `Project Pitch / Technical Spec:\n\n${spec}`,
          config: buildModelConfig(model, task),
        });

        const text = response.text?.trim();
        if (!text) {
          throw new Error(`Cloud model (${model}) returned an empty response.`);
        }
        return {
          text,
          model,
          secondaryFallback: idx > 0,
        };
      } catch (err) {
        lastError = err;
        if (isTransientError(err)) {
          lastTransientError = err;
          if (attempt < maxAttempts) {
            await new Promise((resolve) => setTimeout(resolve, 350 * attempt));
            continue;
          }
          break;
        }
        if (isModelUnavailableError(err)) {
          break;
        }
        throw err;
      }
    }
  }

  throw lastTransientError ?? lastError;
}

export async function streamWithFallback(
  ai: GoogleGenAI,
  spec: string,
  task: TaskType,
  onChunk: (chunkText: string) => void,
): Promise<{ model: string; secondaryFallback: boolean }> {
  const candidates = [
    PRIMARY_CLOUD_MODEL,
    SECONDARY_CLOUD_MODEL,
    TERTIARY_CLOUD_MODEL,
  ];
  let lastError: unknown;
  let lastTransientError: unknown;

  for (let idx = 0; idx < candidates.length; idx++) {
    const model = candidates[idx];
    const maxAttempts = 2;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      let emittedAny = false;

      try {
        const stream = await ai.models.generateContentStream({
          model,
          contents: `Project Pitch / Technical Spec:\n\n${spec}`,
          config: buildModelConfig(model, task),
        });

        for await (const chunk of stream) {
          const chunkText = chunk.text ?? "";
          if (chunkText) {
            emittedAny = true;
            onChunk(chunkText);
          }
        }

        if (!emittedAny) {
          throw new Error(`Cloud model (${model}) returned an empty stream.`);
        }

        return {
          model,
          secondaryFallback: idx > 0,
        };
      } catch (err) {
        lastError = err;
        if (emittedAny) {
          throw err;
        }
        if (isTransientError(err)) {
          lastTransientError = err;
          if (attempt < maxAttempts) {
            await new Promise((resolve) => setTimeout(resolve, 350 * attempt));
            continue;
          }
          break;
        }
        if (isModelUnavailableError(err)) {
          break;
        }
        throw err;
      }
    }
  }

  throw lastTransientError ?? lastError;
}

function extractReadableErrorMessage(raw: string): string {
  let current = raw.trim();

  for (let depth = 0; depth < 3; depth++) {
    const startIdx = current.indexOf("{");
    const endIdx = current.lastIndexOf("}");
    if (startIdx === -1 || endIdx <= startIdx) {
      break;
    }

    const candidateJson = current.slice(startIdx, endIdx + 1);
    try {
      const parsed = JSON.parse(candidateJson) as {
        error?: { message?: unknown } | string;
        message?: unknown;
      };
      const next =
        typeof parsed?.error === "string"
          ? parsed.error
          : typeof parsed?.error?.message === "string"
            ? parsed.error.message
            : typeof parsed?.message === "string"
              ? parsed.message
              : null;

      if (!next || next.trim() === current) {
        break;
      }
      current = next.trim();
    } catch {
      break;
    }
  }

  return current;
}

export function formatUpstreamError(err: unknown): {
  message: string;
  status: number;
} {
  const raw = err instanceof Error ? err.message : "Cloud inference failed.";
  const parsedMessage = extractReadableErrorMessage(raw);

  const status =
    raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED")
      ? 403
      : raw.includes("RESOURCE_EXHAUSTED") || raw.includes("429")
        ? 429
        : raw.includes("503") ||
            raw.includes("UNAVAILABLE") ||
            raw.includes("high demand")
          ? 503
          : 502;

  if (status === 503) {
    return {
      message:
        "Cloud Gemini models are temporarily experiencing high demand (503). Please click Retry in a few seconds.",
      status,
    };
  }

  return { message: parsedMessage, status };
}

export function validateInferBody(body: InferRequestBody): {
  spec?: string;
  task?: TaskType;
  error?: string;
} {
  const rawSpec = typeof body.spec === "string" ? body.spec.trim() : "";
  const task =
    body.task === "quick_polish" || body.task === "deep_critique"
      ? body.task
      : null;

  if (!rawSpec) {
    return {
      error: "Please provide a project pitch or spec before running inference.",
    };
  }
  if (rawSpec.length > 20000) {
    return { error: "Spec exceeds the 20,000 character limit." };
  }
  if (!task) {
    return {
      error: "Invalid inference task. Expected 'quick_polish' or 'deep_critique'.",
    };
  }
  return { spec: rawSpec, task };
}

export async function readNodeJsonBody(
  req: IncomingMessage & { body?: unknown },
): Promise<InferRequestBody> {
  if (req.body && typeof req.body === "object") {
    return req.body as InferRequestBody;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  if (chunks.length === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as InferRequestBody;
  } catch {
    return {};
  }
}
