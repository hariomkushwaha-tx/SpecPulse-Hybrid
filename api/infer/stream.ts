import type { IncomingMessage, ServerResponse } from "node:http";
import {
  createGenAIClient,
  formatUpstreamError,
  readNodeJsonBody,
  streamWithFallback,
  validateInferBody,
} from "../_shared.ts";

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export default async function handler(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
) {
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed. Use POST." });
    return;
  }

  const body = await readNodeJsonBody(req);
  const validation = validateInferBody(body);
  if (validation.error || !validation.spec || !validation.task) {
    sendJson(res, 400, { error: validation.error });
    return;
  }

  const ai = createGenAIClient();
  if (!ai) {
    sendJson(res, 503, {
      error:
        "Server cloud fallback is unavailable because GEMINI_API_KEY is not configured in environment variables.",
    });
    return;
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");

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
}
