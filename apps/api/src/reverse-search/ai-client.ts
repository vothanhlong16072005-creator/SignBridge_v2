import { Injectable } from "@nestjs/common";
import { readConfig } from "../config.js";
import { ApiError } from "../http/api-error.js";

@Injectable()
export class AiClient {
  async post(
    path: "/internal/reverse-search" | "/internal/fingerspelling" | "/internal/studio/compose" | "/internal/assistant/chat",
    input: unknown,
  ): Promise<unknown> {
    const config = readConfig();
    try {
      const response = await fetch(new URL(path, config.AI_SERVICE_URL), {
        method: "POST", redirect: "error", signal: AbortSignal.timeout(config.AI_TIMEOUT_MS),
        headers: { "content-type": "application/json" }, body: JSON.stringify(input),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error("Inference unavailable");
      }
      return await response.json();
    } catch {
      throw new ApiError(503, "AI_UNAVAILABLE", "Inference is temporarily unavailable");
    }
  }
}
