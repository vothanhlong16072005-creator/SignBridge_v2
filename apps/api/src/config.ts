import "dotenv/config";
import { z } from "zod";

const environment = z.object({
  HOST: z.string().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
  CORS_ORIGINS: z.string().default("").transform(value => value.split(",").map(origin => origin.trim()).filter(Boolean)),
  DATABASE_URL: z.string().min(1).optional(),
  FIREBASE_PROJECT_ID: z.string().trim().default(""),
  CONSENT_TERMS_VERSION: z.string().min(1).default("v1"),
  MEDIA_BASE_URL: z.union([z.url({ protocol: /^https?$/ }), z.literal("")]).default(""),
  MEDIA_OBJECT_ROOT: z.string().trim().default(""),
  MODEL_ARTIFACT_ROOT: z.string().trim().default(""),
  AI_SERVICE_URL: z.url({ protocol: /^https?$/ }).default("http://127.0.0.1:8001"),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1).max(60_000).default(5000),
  REVERSE_REQUESTS_PER_MINUTE: z.coerce.number().int().positive().default(12),
  REVERSE_MAX_BYTES: z.coerce.number().int().positive().max(16 * 1024 * 1024).default(16 * 1024 * 1024),
  STUN_URLS: z.string().default("stun:stun.l.google.com:19302")
    .transform(value => value.split(",").map(item => item.trim()).filter(Boolean)),
  TURN_URLS: z.string().default("")
    .transform(value => value.split(",").map(item => item.trim()).filter(Boolean)),
  TURN_SHARED_SECRET: z.string().trim().default(""),
  SIGNALING_PUBLIC_BASE_URL: z.string().trim().default(""),
  FFMPEG_BIN: z.string().trim().default(""),
  RENDER_CACHE_ROOT: z.string().trim().default(""),
});

export function readConfig() {
  const result = environment.safeParse(process.env);
  if (!result.success) throw new Error("Invalid API environment configuration");
  return result.data;
}
