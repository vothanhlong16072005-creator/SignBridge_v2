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
});

export function readConfig() {
  const result = environment.safeParse(process.env);
  if (!result.success) throw new Error("Invalid API environment configuration");
  return result.data;
}
