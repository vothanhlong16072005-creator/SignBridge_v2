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
  EXPO_PUBLIC_USE_MOCK_API: z
    .enum(["true", "false"])
    .optional()
    .default("true"),
  EXPO_PUBLIC_API_BASE_URL: optionalNonEmpty.pipe(z.string().url().optional()),
  EXPO_PUBLIC_MOCK_TOKEN: z.string().min(1).optional().default("demo-learner"),
  EXPO_PUBLIC_FIREBASE_API_KEY: optionalNonEmpty,
  EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: optionalNonEmpty,
  EXPO_PUBLIC_FIREBASE_PROJECT_ID: optionalNonEmpty,
  EXPO_PUBLIC_FIREBASE_APP_ID: optionalNonEmpty,
  EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST: optionalNonEmpty,
});

export interface FirebaseMobileConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  authEmulatorHost?: string;
}

export interface MobileEnvConfig {
  useMockApi: boolean;
  apiBaseUrl: string;
  mockToken: string;
  firebase: FirebaseMobileConfig | null;
}

export function getMobileEnvConfig(): MobileEnvConfig {
  const parsed = envSchema.parse({
    EXPO_PUBLIC_USE_MOCK_API: process.env.EXPO_PUBLIC_USE_MOCK_API,
    EXPO_PUBLIC_API_BASE_URL: process.env.EXPO_PUBLIC_API_BASE_URL,
    EXPO_PUBLIC_MOCK_TOKEN: process.env.EXPO_PUBLIC_MOCK_TOKEN,
    EXPO_PUBLIC_FIREBASE_API_KEY: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN:
      process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    EXPO_PUBLIC_FIREBASE_PROJECT_ID:
      process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    EXPO_PUBLIC_FIREBASE_APP_ID: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
    EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST:
      process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST,
  });

  const useMockApi = parsed.EXPO_PUBLIC_USE_MOCK_API === "true";
  const hasFirebaseConfig =
    Boolean(parsed.EXPO_PUBLIC_FIREBASE_API_KEY) &&
    Boolean(parsed.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN) &&
    Boolean(parsed.EXPO_PUBLIC_FIREBASE_PROJECT_ID) &&
    Boolean(parsed.EXPO_PUBLIC_FIREBASE_APP_ID);

  return {
    useMockApi,
    apiBaseUrl:
      parsed.EXPO_PUBLIC_API_BASE_URL ??
      (useMockApi ? MOCK_BASE_URL : "http://10.0.2.2:3001/api/v1"),
    mockToken: parsed.EXPO_PUBLIC_MOCK_TOKEN,
    firebase: hasFirebaseConfig
      ? {
          apiKey: parsed.EXPO_PUBLIC_FIREBASE_API_KEY!,
          authDomain: parsed.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN!,
          projectId: parsed.EXPO_PUBLIC_FIREBASE_PROJECT_ID!,
          appId: parsed.EXPO_PUBLIC_FIREBASE_APP_ID!,
          authEmulatorHost: parsed.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST,
        }
      : null,
  };
}

