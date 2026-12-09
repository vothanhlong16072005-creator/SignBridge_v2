import { randomUUID } from "node:crypto";
import { Body, Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { contracts } from "@signbridge/api-sdk";
import { AuthGuard } from "../auth/auth.guard.js";
import { ApiError } from "../http/api-error.js";
import { AiClient } from "../reverse-search/ai-client.js";

const fallbackReasons = new Set(["timeout", "provider_unconfigured", "provider_unavailable"]);

@Controller("studio")
@UseGuards(AuthGuard)
export class StudioController {
  constructor(private readonly ai: AiClient) {}

  @Post("compose")
  @HttpCode(200)
  async compose(@Body() body: unknown) {
    const input = contracts.studioComposeInput.safeParse(body);
    if (!input.success) throw new ApiError(422, "INVALID_TOKENS", "Invalid composition input");
    const { tokens } = input.data;
    const request_id = randomUUID();
    const fallback = { request_id, tokens, status: "fallback", sentence: null, fallback_reason: "provider_unavailable" };
    try {
      const reply = contracts.studioComposeResult.safeParse(await this.ai.post("/internal/studio/compose", input.data));
      if (!reply.success) return fallback;
      const { status, sentence, fallback_reason } = reply.data;
      if (status === "ok" && sentence?.trim() && sentence.length <= 4096 &&
        tokens.length === reply.data.tokens.length && tokens.every((token, i) => token === reply.data.tokens[i])) {
        return { request_id, tokens, status, sentence, fallback_reason: null };
      }
      if (status === "fallback" && fallback_reason && fallbackReasons.has(fallback_reason)) {
        return { ...fallback, fallback_reason };
      }
    } catch {
      // The editable token sequence survives an unreachable provider or an expired HTTP deadline.
    }
    return fallback;
  }
}
