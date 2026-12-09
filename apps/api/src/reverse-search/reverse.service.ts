import { Injectable } from "@nestjs/common";
import { contracts } from "@signbridge/api-sdk";
import { consentIsActive } from "@signbridge/shared-domain";
import { z } from "zod";
import { Database } from "../auth/database.js";
import type { UserId } from "../auth/identity.js";
import { readConfig } from "../config.js";
import { ApiError } from "../http/api-error.js";
import { publicSign } from "../signs/published-content.js";
import { AiClient } from "./ai-client.js";
import { reverseManifestHash, reverseModel, reverseSchema } from "./model.js";

const ranked = z.object({
  model_version: z.literal(reverseModel),
  status: z.enum(["matched", "insufficient_signal"]),
  candidates: z.array(z.object({ label_index: z.int().nonnegative(), score: z.number().min(0).max(1) })).max(5),
});
const retentionMs = 30 * 86_400_000;
const scope = { purpose: "reverse_landmarks", scope_key: "account" } as const;
const unavailable = () => new ApiError(503, "AI_UNAVAILABLE", "Inference is temporarily unavailable");

@Injectable()
export class ReverseService {
  constructor(private readonly db: Database, private readonly ai: AiClient) {}

  async search(user_id: UserId, body: unknown) {
    const config = readConfig();
    const parsed = contracts.searchInput.safeParse(body);
    if (!parsed.success || parsed.data.landmarks.some(frame => frame.length !== 543 ||
      frame.some(point => point.some(value => Math.abs(value) > 3.4e38)))) {
      throw new ApiError(422, "INVALID_LANDMARK_SHAPE", "Invalid landmark shape");
    }
    const input = parsed.data;
    if (input.model_version !== reverseModel || input.schema_version !== reverseSchema) {
      throw new ApiError(422, "UNSUPPORTED_MODEL", "Unsupported model or landmark schema");
    }
    const request = await this.db.withUserLock(user_id, async tx => {
      const now = new Date();
      const grant = await tx.userConsent.findFirst({ where: { user_id, ...scope, revoked_at: null } });
      if (!grant || !consentIsActive({ ...scope, terms_version: grant.terms_version,
        granted_at: grant.granted_at.toISOString(), revoked_at: null, expires_at: grant.expires_at.toISOString() },
        { ...scope, terms_version: config.CONSENT_TERMS_VERSION, at: now.toISOString() })) {
        throw new ApiError(403, "CONSENT_REQUIRED", "Active consent is required");
      }
      // A fixed TTL lets the expiry index also bound the rolling one-minute window.
      const expires_at = new Date(now.getTime() + retentionMs);
      const count = await tx.reverseRequest.count({ where: { user_id,
        expires_at: { gt: new Date(expires_at.getTime() - 60_000) } } });
      if (count >= config.REVERSE_REQUESTS_PER_MINUTE) {
        throw new ApiError(429, "RATE_LIMITED", "Too many reverse searches");
      }
      const model = await tx.modelVersion.findUnique({ where: { version: reverseModel }, select: { manifest_hash: true } });
      if (model?.manifest_hash !== reverseManifestHash) throw unavailable();
      return tx.reverseRequest.create({ data: { user_id, model_version: reverseModel, candidate_sign_ids: [], expires_at } });
    });
    const result = ranked.safeParse(await this.ai.post("/internal/reverse-search", input));
    if (!result.success) throw unavailable();
    const { status, candidates: predictions } = result.data;
    if ((status === "matched") !== (predictions.length > 0)) throw unavailable();
    const candidates = await this.db.$transaction(async tx => {
      const mappings = await tx.modelLabel.findMany({ where: { version: reverseModel, sign: publicSign,
        label_index: { in: predictions.map(row => row.label_index) } }, select: { label_index: true, sign_id: true } });
      const ids = new Map(mappings.map(row => [row.label_index, row.sign_id]));
      const seen = new Set<string>();
      const published = predictions.sort((a, b) => b.score - a.score).flatMap(row => {
        const sign_id = ids.get(row.label_index);
        if (!sign_id || seen.has(sign_id)) return [];
        seen.add(sign_id);
        return [{ sign_id, score: row.score }];
      });
      await tx.reverseRequest.update({ where: { id: request.id }, data: { candidate_sign_ids: [...seen] } });
      return published;
    });
    return { request_id: request.id, status: candidates.length ? "matched" : "insufficient_signal", candidates };
  }

  feedback(user_id: UserId, id: string, body: unknown) {
    if (!z.uuid().safeParse(id).success) throw new ApiError(404, "NOT_FOUND", "Unknown request");
    const parsed = contracts.feedback.safeParse(body);
    if (!parsed.success) throw new ApiError(422, "INVALID_FEEDBACK", "Invalid feedback selection");
    const selected_sign_id = parsed.data.selected_sign_id?.toLowerCase() ?? null;
    return this.db.withUserLock(user_id, async tx => {
      // Lock the owned parent until the feedback commits, including against the retention worker.
      const rows = await tx.$queryRaw<{ expires_at: Date; candidate_sign_ids: string[] }[]>
        `SELECT expires_at, candidate_sign_ids FROM reverse_requests
          WHERE id = ${id}::uuid AND user_id = ${user_id}::uuid FOR UPDATE`;
      const request = rows[0];
      if (!request) throw new ApiError(404, "NOT_FOUND", "Unknown request");
      if (request.expires_at.getTime() <= Date.now()) throw new ApiError(410, "REQUEST_EXPIRED", "Request expired");
      if (selected_sign_id && !request.candidate_sign_ids.includes(selected_sign_id)) {
        throw new ApiError(422, "INVALID_FEEDBACK", "The selection must be a returned candidate");
      }
      const previous = await tx.reverseFeedback.findUnique({ where: { request_id: id } });
      if (previous && previous.selected_sign_id !== selected_sign_id) {
        throw new ApiError(409, "FEEDBACK_CONFLICT", "A different selection was already submitted");
      }
      if (!previous) await tx.reverseFeedback.create({ data: { request_id: id, selected_sign_id } });
      return { status: previous ? 200 : 201, value: { request_id: id, selected_sign_id } };
    });
  }
}
