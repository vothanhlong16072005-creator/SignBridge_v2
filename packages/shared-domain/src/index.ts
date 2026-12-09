import { z } from "zod";

const id = z.uuid();
const revision = z.int().positive();
const timestamp = z.iso.datetime({ offset: true });

export const roleSchema = z.enum(["learner", "editor", "reviewer", "admin"]);
export const skillSchema = z.enum(["receptive", "expressive"]);
export const outcomeSchema = z.enum(["matched", "incorrect", "insufficient_signal", "skipped"]);
export const consentPurposeSchema = z.enum(["camera", "reverse_landmarks", "training_contribution"]);
export const progressSchema = z.strictObject({
  locked_revision: revision,
  current_position: z.int().nonnegative(),
  status: z.enum(["in_progress", "completed"]),
});
export const attemptSchema = z.strictObject({
  attempt_id: id, sign_id: id, lesson_id: id.nullable(), lesson_revision: revision.nullable(),
  skill: skillSchema, outcome: outcomeSchema, occurred_at: timestamp, assisted: z.boolean(),
  model_version: z.string().min(1).nullish(),
}).refine(value => (value.lesson_id === null) === (value.lesson_revision === null), "Lesson ID and revision must be provided together");
export const mediaSchema = z.strictObject({
  kind: z.enum(["video", "poster"]), variant_label: z.string().min(1), is_primary: z.boolean(),
  object_key: z.string().min(1), source: z.string().min(1), rights_scope: z.string().min(1),
});
export const savedSignSchema = z.object({ sign_id: id, saved_at: timestamp });
export const consentSchema = z.strictObject({
  scope_key: z.string().min(1), granted: z.boolean(), terms_version: z.string().min(1),
});

export type Attempt = z.infer<typeof attemptSchema>;
export type Progress = z.infer<typeof progressSchema>;
export type Consent = z.infer<typeof consentSchema>;
export type ConsentPurpose = z.infer<typeof consentPurposeSchema>;
type Role = z.infer<typeof roleSchema>;

export function permissionForRole(role: Role, permission: "edit" | "publish" | "revoke"): boolean {
  return role === "admin" || (permission === "edit" ? role === "editor" : role === "reviewer");
}

export function mergeProgress(current: Progress | null, incoming: Progress, steps: number): Progress {
  if (current && current.locked_revision !== incoming.locked_revision) throw new Error("Locked revision mismatch");
  if (incoming.current_position > steps || (incoming.status === "completed") !== (incoming.current_position === steps)) {
    throw new Error("Progress position does not match status");
  }
  return current && current.current_position >= incoming.current_position ? current : incoming;
}

export function consentScopeMatches(purpose: ConsentPurpose, scope: string): boolean {
  return purpose === "camera" ? id.safeParse(scope).success : scope === "account";
}

interface ConsentIdentity { purpose: ConsentPurpose; scope_key: string; terms_version: string }
interface ConsentRecord extends ConsentIdentity { granted_at: string; revoked_at: string | null; expires_at: string }
export function consentIsActive(record: ConsentRecord, query: ConsentIdentity & { at: string }): boolean {
  const at = Date.parse(query.at);
  return consentScopeMatches(query.purpose, query.scope_key) && record.purpose === query.purpose &&
    record.scope_key === query.scope_key && record.terms_version === query.terms_version &&
    Date.parse(record.granted_at) <= at && at < Date.parse(record.expires_at) &&
    (record.revoked_at === null || at < Date.parse(record.revoked_at));
}

export function canonicalAttempt(input: Attempt): string {
  const attempt = attemptSchema.parse(input);
  return JSON.stringify({
    ...attempt, occurred_at: new Date(attempt.occurred_at).toISOString(), model_version: attempt.model_version ?? null,
  });
}

interface Review {
  sign_id: string;
  skill: Attempt["skill"];
  interval_days: number;
  repetitions: number;
  ease: number;
  due_at: string;
}

export function replayAttempts(attempts: readonly Attempt[]): { xp: number; reviews: Review[] } {
  const unique = new Map<string, string>();
  for (const attempt of attempts) {
    const canonical = canonicalAttempt(attempt);
    const previous = unique.get(attempt.attempt_id);
    if (previous && previous !== canonical) throw new Error("Conflicting attempt ID");
    unique.set(attempt.attempt_id, canonical);
  }
  const ordered = [...unique.values()].map(payload => attemptSchema.parse(JSON.parse(payload))).sort((left, right) =>
    Date.parse(left.occurred_at) - Date.parse(right.occurred_at) || left.attempt_id.localeCompare(right.attempt_id));
  const reviews = new Map<string, Review>();
  let xp = 0;
  for (const attempt of ordered) {
    if (attempt.outcome === "skipped" || attempt.outcome === "insufficient_signal") continue;
    const key = attempt.sign_id + "/" + attempt.skill;
    const previous = reviews.get(key);
    const quality = attempt.outcome === "incorrect" ? 2 : attempt.assisted ? 3 : 5;
    const ease = previous?.ease ?? 2.5;
    const repetitions = quality < 3 ? 0 : (previous?.repetitions ?? 0) + 1;
    const interval_days = repetitions <= 1 ? 1 : repetitions === 2 ? 6
      : Math.min(36_500, Math.round((previous?.interval_days ?? 1) * ease));
    if (attempt.outcome === "matched") xp += attempt.assisted ? 5 : 10;
    reviews.set(key, {
      sign_id: attempt.sign_id, skill: attempt.skill, interval_days, repetitions,
      ease: Math.max(1.3, ease + 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)),
      due_at: new Date(Date.parse(attempt.occurred_at) + interval_days * 86_400_000).toISOString(),
    });
  }
  return { xp, reviews: [...reviews.values()] };
}

export const roomStatusSchema = z.enum(["waiting", "active", "ended"]);
export const roomRoleSchema = z.enum(["host", "guest"]);
export const subtitleSourceSchema = z.enum(["stt", "sign_recognition", "manual_correction"]);
export const signalingEventSchema = z.strictObject({
  room_id: id,
  event_id: id,
  kind: z.enum(["offer", "answer", "ice_candidate", "leave", "stream_reset"]),
  negotiation_id: z.string().min(1).optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
});
export const subtitleEventSchema = z.strictObject({
  type: z.literal("subtitle"),
  room_id: id,
  stream_id: id,
  sender_id: id,
  sequence_id: z.int().positive(),
  source: subtitleSourceSchema,
  text: z.string().max(1000),
  is_final: z.boolean(),
  created_at: timestamp,
});

export type RoomStatus = z.infer<typeof roomStatusSchema>;
export type RoomRole = z.infer<typeof roomRoleSchema>;
export type SubtitleSource = z.infer<typeof subtitleSourceSchema>;
export type SignalingEvent = z.infer<typeof signalingEventSchema>;
export type SubtitleEvent = z.infer<typeof subtitleEventSchema>;
