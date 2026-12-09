import { z } from "zod";
import { roleSchema, roomRoleSchema, roomStatusSchema, skillSchema, consentPurposeSchema, outcomeSchema } from "@signbridge/shared-domain";

export const REVERSE_SEARCH_MODEL_VERSION = "asl-practice-popsign-1";
export const REVERSE_SEARCH_SCHEMA_VERSION = "holistic-543";
export const REVERSE_SEARCH_LANDMARKS_PER_FRAME = 543;
export const SPELLING_MODEL_VERSION = "asl-fs-en-v1";

export const id = z.uuid();
export const revision = z.int().positive();
export const status = z.enum(["in_progress", "completed"]);
export const page = <T extends z.ZodType>(item: T) =>
  z.object({ items: z.array(item), next_cursor: z.string().nullable() });

export const signSummary = z.object({
  id, gloss: z.string(), meaning_vi: z.string(), topic: z.string(),
  poster_url: z.string().nullable(), practice_available: z.boolean(),
  synonyms: z.array(z.string()).optional(),
  confusable_sign_ids: z.array(id).optional(),
});
export const mediaInput = z.object({
  kind: z.enum(["video", "poster"]), variant_label: z.string().min(1),
  is_primary: z.boolean(), object_key: z.string().min(1), source: z.string().min(1), rights_scope: z.string().min(1),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  bytes: z.int().nonnegative().optional(),
  expected_revision: revision.optional(),
});
export const asset = mediaInput.omit({ expected_revision: true }).extend({
  id, sign_id: id, revoked_at: z.string().nullable(),
  revoke_reason: z.string().nullable().optional(),
  revision: revision.optional(),
  url: z.string().nullable().optional(),
});
export const signDetail = signSummary.extend({
  content_revision: revision, instructions_vi: z.string(),
  media: z.array(asset), variants: z.array(z.object({ variant_label: z.string(), media_ids: z.array(id) })),
});
export const draftInput = signSummary.pick({ gloss: true, meaning_vi: true, topic: true }).extend({
  instructions_vi: z.string().max(4000).optional(),
});
export const patchSign = draftInput.partial().extend({ expected_revision: revision });
export const patchMedia = mediaInput.partial().extend({ expected_revision: revision });
export const staffSignStatus = z.enum(["draft", "published", "retired"]);
export const staffSignItem = z.object({
  id,
  gloss: z.string(),
  meaning_vi: z.string(),
  topic: z.string(),
  status: staffSignStatus,
  revision,
  instructions_vi: z.string().optional().default(""),
  last_edited_by: id.nullable().optional().default(null),
  updated_at: z.string().optional(),
  media: z.array(asset).optional().default([]),
});
export const lesson = z.object({ lesson_id: id, title: z.string(), revision, pack_id: id });
export const lessonDetail = lesson.extend({ steps: z.array(z.object({
  position: z.int().nonnegative(), sign_id: id, kind: z.enum(["watch","recall","practice"]), media: z.array(asset),
})), minimum_model_version: z.string() });
export const pack = z.object({ pack_id: id, revision, bytes: z.int().nonnegative() });
export const packManifest = pack.extend({ assets: z.array(z.object({
  uri: z.string(), bytes: z.int().nonnegative(), sha256: z.string().regex(/^[a-f0-9]{64}$/),
})), model_manifest: z.object({
  version: z.string(), uri: z.string().nullable(), fixture_only: z.boolean(),
  manifests_by_runtime: z.object({ onnx: z.string().optional(), litert: z.string().optional() }).optional(),
}) });
export const profile = z.object({ id, display_name: z.string(), role: roleSchema, permissions: z.array(z.string()), settings: z.object({ locale: z.string() }) });
export const progress = z.object({ lesson_id: id, locked_revision: revision, current_position: z.int().nonnegative(), status, updated_at: z.iso.datetime() });
export const consent = z.object({ purpose: consentPurposeSchema, scope_key: z.string(), granted: z.boolean(), terms_version: z.string(),
  granted_at: z.iso.datetime().nullable(), revoked_at: z.iso.datetime().nullable(), expires_at: z.iso.datetime().nullable() });
export const attemptReceipt = z.object({ attempt_id: id, outcome: outcomeSchema });
export const review = z.object({ sign_id: id, skill: skillSchema, due_at: z.iso.datetime() });
export const searchInput = z.object({ model_version: z.string().min(1), schema_version: z.string().min(1), landmarks: z.array(z.array(z.tuple([z.number(),z.number(),z.number()]))).max(300) });
export const searchResult = z.object({ request_id: id, status: z.enum(["matched","insufficient_signal"]), candidates: z.array(z.object({ sign_id: id, score: z.number().min(0).max(1) })).max(5) });
export const fingerspellingInput = z.object({
  model_version: z.string().min(1),
  schema_version: z.string().min(1),
  landmarks: z.array(z.array(z.tuple([z.number(), z.number(), z.number()]))).max(300),
});
export const fingerspellingResult = z.object({
  request_id: id,
  model_version: z.string().min(1),
  status: z.enum(["matched", "insufficient_signal"]),
  text: z.string(),
  confidence: z.number().min(0).max(1),
});
export const feedback = z.object({ selected_sign_id: id.nullable() });
export const studioComposeInput = z.object({
  tokens: z.array(z.string().trim().min(1)).min(1).max(64),
  locale: z.enum(["vi", "en"]).default("vi"),
  preserve_negation: z.boolean().optional(),
});
export const studioComposeResult = z.object({
  request_id: id,
  status: z.enum(["ok", "fallback"]),
  sentence: z.string().nullable(),
  tokens: z.array(z.string()),
  fallback_reason: z.string().nullable().optional(),
  model_version: z.string().nullable().optional(),
});
export const renderVideoInput = z.object({
  text: z.string().trim().min(1).max(300),
  locale: z.enum(["vi", "en"]).default("vi"),
  fallback_fingerspell: z.boolean().optional().default(true),
  speed: z.union([z.literal(0.5), z.literal(0.75), z.literal(1)]).optional().default(1),
});
export const renderVideoSegment = z.object({
  token: z.string(),
  gloss: z.string(),
  meaning_vi: z.string(),
  sign_id: id.optional(),
  is_fingerspelled: z.boolean(),
  start_ms: z.int().nonnegative(),
  end_ms: z.int().nonnegative(),
});
export const renderVideoResult = z.object({
  request_id: id,
  video_url: z.string().min(1),
  duration_ms: z.int().positive(),
  gloss_tokens: z.array(z.string()),
  segments: z.array(renderVideoSegment),
  missing_tokens: z.array(z.string()),
  cache_hit: z.boolean(),
});
export const roomSummary = z.object({
  room_id: id,
  invite_code: z.string().min(1),
  host_id: id,
  status: roomStatusSchema,
  created_at: z.iso.datetime(),
  expires_at: z.iso.datetime(),
});
export const roomParticipant = z.object({
  user_id: id,
  role: roomRoleSchema,
  joined_at: z.iso.datetime(),
});
export const roomJoinInput = z.object({
  invite_code: z.string().min(1).optional(),
});
export const roomJoinResult = z.object({
  room_id: id,
  role: roomRoleSchema,
  participants: z.array(roomParticipant),
  signaling_url: z.string().min(1),
  signaling_ticket: z.string().min(1),
  expires_at: z.iso.datetime(),
});
export const iceServer = z.object({
  urls: z.array(z.string().min(1)).min(1),
  username: z.string().optional(),
  credential: z.string().optional(),
});
export const roomIceServers = z.object({
  ice_servers: z.array(iceServer),
  ttl_seconds: z.int().positive(),
  expires_at: z.iso.datetime(),
});
export const roomEndResult = z.object({
  room_id: id,
  status: z.literal("ended"),
  ended_at: z.iso.datetime(),
});
export const versionResult = z.object({ id, revision });
export const leaderboardEntry = z.object({
  user_id: id,
  display_name: z.string(),
  total_xp: z.int().nonnegative(),
  rank: z.int().positive(),
  is_me: z.boolean(),
});
export const leaderboardResult = z.object({
  entries: z.array(leaderboardEntry),
  my_rank: z.int().positive().nullable(),
  my_total_xp: z.int().nonnegative(),
});
export const dailyXpEntry = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  xp: z.int().nonnegative(),
  attempts: z.int().nonnegative(),
});
export const topicMasteryEntry = z.object({
  topic: z.string(),
  attempts: z.int().nonnegative(),
  accuracy_percent: z.number().min(0).max(100),
});
export const learnerAnalytics = z.object({
  current_streak_days: z.int().nonnegative(),
  longest_streak_days: z.int().nonnegative(),
  total_xp: z.int().nonnegative(),
  total_attempts: z.int().nonnegative(),
  matched_attempts: z.int().nonnegative(),
  accuracy_percent: z.number().min(0).max(100),
  daily_xp: z.array(dailyXpEntry),
  topic_mastery: z.array(topicMasteryEntry),
});
export const learningLevelSchema = z.enum(["beginner", "intermediate", "advanced"]);
export const learningProfileInput = z.object({
  daily_goal_xp: z.int().min(10).max(500).default(30),
  level: learningLevelSchema.default("beginner"),
  preferred_topics: z.array(z.string().trim().min(1)).max(12).default([]),
  placement_score: z.int().min(0).max(5).nullable().optional(),
});
export const learningProfileResult = learningProfileInput.extend({
  updated_at: z.iso.datetime().nullable(),
});
export const lessonRecommendation = lesson.extend({
  reason_vi: z.string(),
  priority: z.enum(["high", "medium", "low"]),
  completed_steps: z.int().nonnegative().optional(),
});
export const recommendationsResult = z.object({
  level: learningLevelSchema,
  recommended_daily_xp: z.int().positive(),
  due_reviews_count: z.int().nonnegative(),
  recommendations: z.array(lessonRecommendation),
});
export const assistantChatInput = z.object({
  message: z.string().trim().min(1).max(600),
  locale: z.enum(["vi", "en"]).default("vi"),
});
export const assistantReferencedSign = z.object({
  id,
  gloss: z.string(),
  meaning_vi: z.string(),
  topic: z.string(),
});
export const assistantChatResult = z.object({
  request_id: id,
  reply: z.string(),
  provider: z.enum(["llm", "fallback"]),
  referenced_signs: z.array(assistantReferencedSign),
});
export const errorEnvelope = z.object({
  error: z.object({
    code: z.string(), message: z.string(), request_id: z.string(),
    state: progress.optional(), terms_version: z.string().optional(),
  }),
});
