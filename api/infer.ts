import type { IncomingMessage, ServerResponse } from "node:http";
import {
  createGenAIClient,
  formatUpstreamError,
  generateWithFallback,
  readNodeJsonBody,
  validateInferBody,
} from "./_shared.ts";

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

  const start = performance.now();
  try {
    const result = await generateWithFallback(
      ai,
      validation.spec,
      validation.task,
    );
    const latencyMs = Math.round(performance.now() - start);
    sendJson(res, 200, {
      text: result.text,
      model: result.model,
      secondaryFallback: result.secondaryFallback,
      latencyMs,
    });
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    const { message, status } = formatUpstreamError(err);
    sendJson(res, status, {
      error: message,
      latencyMs,
    });
  }
}
