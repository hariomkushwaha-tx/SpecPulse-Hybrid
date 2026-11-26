import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createGenAIClient,
  formatUpstreamError,
  generateWithFallback,
  PRIMARY_CLOUD_MODEL,
  SECONDARY_CLOUD_MODEL,
  streamWithFallback,
  validateInferBody,
  type InferRequestBody,
} from "./api/_shared.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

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
