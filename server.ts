import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";
const PRIMARY_CLOUD_MODEL = "gemini-4-hydrogen";
const SECONDARY_CLOUD_MODEL = "gemini-3.1-flash-lite";

type TaskType = "quick_polish" | "deep_critique";

interface InferRequestBody {
  spec?: unknown;
  task?: unknown;
}

function getSystemInstruction(task: TaskType): string {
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

function createGenAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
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

async function generateWithFallback(
  ai: GoogleGenAI,
  spec: string,
  task: TaskType,
): Promise<{ text: string; model: string; secondaryFallback: boolean }> {
  const candidates = [PRIMARY_CLOUD_MODEL, SECONDARY_CLOUD_MODEL];
  let lastError: unknown;

  for (let idx = 0; idx < candidates.length; idx++) {
    const model = candidates[idx];
    const maxAttempts = idx === 0 ? 2 : 2;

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
        if (!isTransientError(err) || attempt === maxAttempts) {
          break;
        }
        const backoffMs = 250 * attempt;
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }

    if (!isTransientError(lastError)) {
      throw lastError;
    }
  }

  throw lastError;
}

async function streamWithFallback(
  ai: GoogleGenAI,
  spec: string,
  task: TaskType,
  onChunk: (chunkText: string) => void,
): Promise<{ model: string; secondaryFallback: boolean }> {
  const candidates = [PRIMARY_CLOUD_MODEL, SECONDARY_CLOUD_MODEL];
  let lastError: unknown;

  for (let idx = 0; idx < candidates.length; idx++) {
    const model = candidates[idx];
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
      // Only fall back to secondary model if we haven't already started streaming tokens
      if (emittedAny || !isTransientError(err)) {
        throw err;
      }
    }
  }

  throw lastError;
}

function formatUpstreamError(err: unknown): { message: string; status: number } {
  const raw = err instanceof Error ? err.message : "Cloud inference failed.";
  let parsedMessage = raw;

  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number } };
    if (parsed?.error?.message) {
      parsedMessage = parsed.error.message;
    }
  } catch {
    // Keep raw message if not JSON
  }

  const status =
    raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED")
      ? 403
      : raw.includes("RESOURCE_EXHAUSTED")
        ? 429
        : raw.includes("503") || raw.includes("UNAVAILABLE")
          ? 503
          : 502;

  return { message: parsedMessage, status };
}

function validateInferBody(body: InferRequestBody): {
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

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "256kb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    const ai = createGenAIClient();
    res.json({
      ok: true,
      cloudFallbackReady: Boolean(ai),
      model: PRIMARY_CLOUD_MODEL,
      secondaryModel: SECONDARY_CLOUD_MODEL,
    });
  });

  app.post("/api/infer", async (req: Request, res: Response) => {
    const validation = validateInferBody((req.body ?? {}) as InferRequestBody);
    if (validation.error || !validation.spec || !validation.task) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const ai = createGenAIClient();
    if (!ai) {
      res.status(503).json({
        error: "Server cloud fallback is unavailable because GEMINI_API_KEY is not configured in environment secrets.",
      });
      return;
    }

    const start = performance.now();
    try {
      const result = await generateWithFallback(
        ai,
        validation.spec,
        validation.task,
      );
      const latencyMs = Math.round(performance.now() - start);
      res.json({
        text: result.text,
        model: result.model,
        secondaryFallback: result.secondaryFallback,
        latencyMs,
      });
    } catch (err) {
      const latencyMs = Math.round(performance.now() - start);
      const { message, status } = formatUpstreamError(err);
      res.status(status).json({
        error: message,
        latencyMs,
      });
    }
  });

  app.post("/api/infer/stream", async (req: Request, res: Response) => {
    const validation = validateInferBody((req.body ?? {}) as InferRequestBody);
    if (validation.error || !validation.spec || !validation.task) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const ai = createGenAIClient();
    if (!ai) {
      res.status(503).json({
        error: "Server cloud fallback is unavailable because GEMINI_API_KEY is not configured in environment secrets.",
      });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const writeEvent = (payload: Record<string, unknown>) => {
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    const start = performance.now();
    try {
      const meta = await streamWithFallback(
        ai,
        validation.spec,
        validation.task,
        (chunkText) => {
          writeEvent({ type: "chunk", text: chunkText });
        },
      );
      const latencyMs = Math.round(performance.now() - start);
      writeEvent({
        type: "done",
        model: meta.model,
        secondaryFallback: meta.secondaryFallback,
        latencyMs,
      });
      res.end();
    } catch (err) {
      const latencyMs = Math.round(performance.now() - start);
      const { message } = formatUpstreamError(err);
      writeEvent({ type: "error", error: message, latencyMs });
      res.end();
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req: Request, res: Response) => {
      const indexPath = path.join(distDir, "index.html");
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send("Build artifacts not found. Run npm run build first.");
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`SpecPulse Hybrid server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
