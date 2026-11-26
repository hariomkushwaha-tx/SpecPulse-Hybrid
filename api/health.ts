import type { IncomingMessage, ServerResponse } from "node:http";
import {
  createGenAIClient,
  PRIMARY_CLOUD_MODEL,
  SECONDARY_CLOUD_MODEL,
} from "./_shared.ts";

export default function handler(_req: IncomingMessage, res: ServerResponse) {
  const ai = createGenAIClient();
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(
    JSON.stringify({
      ok: true,
      cloudFallbackReady: Boolean(ai),
      model: PRIMARY_CLOUD_MODEL,
      secondaryModel: SECONDARY_CLOUD_MODEL,
    }),
  );
}
