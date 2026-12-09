import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { contracts } from "@signbridge/api-sdk";
import { consentIsActive } from "@signbridge/shared-domain";
import { z } from "zod";
import { Database } from "../auth/database.js";
import type { UserId } from "../auth/identity.js";
import { readConfig } from "../config.js";
import { ApiError } from "../http/api-error.js";
import { AiClient } from "../reverse-search/ai-client.js";
import { reverseSchema } from "../reverse-search/model.js";

const spellingOutput = z.object({
  model_version: z.literal(contracts.SPELLING_MODEL_VERSION),
  status: z.enum(["matched", "insufficient_signal"]),
  text: z.string(),
  confidence: z.number().min(0).max(1),
});

const scope = { purpose: "reverse_landmarks", scope_key: "account" } as const;
const unavailable = () => new ApiError(503, "AI_UNAVAILABLE", "Inference is temporarily unavailable");

@Injectable()
export class FingerspellingService {
  constructor(private readonly db: Database, private readonly ai: AiClient) {}

  async recognize(user_id: UserId, body: unknown) {
    const config = readConfig();
    const parsed = contracts.fingerspellingInput.safeParse(body);
    if (
      !parsed.success ||
      parsed.data.landmarks.some(
        frame => frame.length !== 543 || frame.some(point => point.some(value => !Number.isFinite(value) || Math.abs(value) > 3.4e38)),
      )
    ) {
      throw new ApiError(422, "INVALID_LANDMARK_SHAPE", "Invalid landmark shape");
    }
    const input = parsed.data;
    if (input.model_version !== contracts.SPELLING_MODEL_VERSION || input.schema_version !== reverseSchema) {
      throw new ApiError(422, "UNSUPPORTED_MODEL", "Unsupported model or landmark schema");
    }

    await this.db.withUserLock(user_id, async tx => {
      const now = new Date();
      const grant = await tx.userConsent.findFirst({ where: { user_id, ...scope, revoked_at: null } });
      if (
        !grant ||
        !consentIsActive(
          {
            ...scope,
            terms_version: grant.terms_version,
            granted_at: grant.granted_at.toISOString(),
            revoked_at: null,
            expires_at: grant.expires_at.toISOString(),
          },
          { ...scope, terms_version: config.CONSENT_TERMS_VERSION, at: now.toISOString() },
        )
      ) {
        throw new ApiError(403, "CONSENT_REQUIRED", "Active consent is required");
      }
    });

    const result = spellingOutput.safeParse(await this.ai.post("/internal/fingerspelling", input));
    if (!result.success) throw unavailable();
    return {
      request_id: randomUUID(),
      ...result.data,
    };
  }
}

