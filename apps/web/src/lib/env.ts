import { z } from "zod";
import { MOCK_BASE_URL } from "@signbridge/api-sdk/mock";

const optionalNonEmpty = z
  .string()
  .optional()
  .transform((val) => {
    const trimmed = val?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : undefined;
  });

const envSchema = z.object({
  NEXT_PUBLIC_USE_MOCK_API: z
    .enum(["true", "false"])
    .optional()
    .default("true"),
  NEXT_PUBLIC_API_BASE_URL: optionalNonEmpty.pipe(z.string().url().optional()),
  NEXT_PUBLIC_MOCK_TOKEN: z.string().min(1).optional().default("demo-learner"),
  NEXT_PUBLIC_FIREBASE_API_KEY: optionalNonEmpty,
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: optionalNonEmpty,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: optionalNonEmpty,
  NEXT_PUBLIC_FIREBASE_APP_ID: optionalNonEmpty,
  NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST: optionalNonEmpty,
});

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  authEmulatorHost?: string;
}

export interface WebEnvConfig {
  useMockApi: boolean;
  apiBaseUrl: string;
  mockToken: string;
  firebase: FirebaseWebConfig | null;
}

export function getWebEnvConfig(): WebEnvConfig {
  const parsed = envSchema.parse({
    NEXT_PUBLIC_USE_MOCK_API: process.env.NEXT_PUBLIC_USE_MOCK_API,
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
    NEXT_PUBLIC_MOCK_TOKEN: process.env.NEXT_PUBLIC_MOCK_TOKEN,
    NEXT_PUBLIC_FIREBASE_API_KEY: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID:
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    NEXT_PUBLIC_FIREBASE_APP_ID: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST:
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST,
  });

  const useMockApi = parsed.NEXT_PUBLIC_USE_MOCK_API === "true";
  const hasFirebaseConfig =
    Boolean(parsed.NEXT_PUBLIC_FIREBASE_API_KEY) &&
    Boolean(parsed.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN) &&
    Boolean(parsed.NEXT_PUBLIC_FIREBASE_PROJECT_ID) &&
    Boolean(parsed.NEXT_PUBLIC_FIREBASE_APP_ID);

  return {
    useMockApi,
    apiBaseUrl:
      parsed.NEXT_PUBLIC_API_BASE_URL ??
      (useMockApi ? MOCK_BASE_URL : "http://localhost:3001/api/v1"),
    mockToken: parsed.NEXT_PUBLIC_MOCK_TOKEN,
    firebase: hasFirebaseConfig
      ? {
          apiKey: parsed.NEXT_PUBLIC_FIREBASE_API_KEY!,
          authDomain: parsed.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN!,
          projectId: parsed.NEXT_PUBLIC_FIREBASE_PROJECT_ID!,
          appId: parsed.NEXT_PUBLIC_FIREBASE_APP_ID!,
          authEmulatorHost: parsed.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST,
        }
      : null,
  };
}
