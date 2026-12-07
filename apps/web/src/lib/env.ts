import { z } from "zod";
import { MOCK_BASE_URL } from "@signbridge/api-sdk/mock";

const envSchema = z.object({
  NEXT_PUBLIC_USE_MOCK_API: z
    .enum(["true", "false"])
    .optional()
    .default("true"),
  NEXT_PUBLIC_API_BASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_MOCK_TOKEN: z.string().min(1).optional().default("demo-learner"),
});

export interface WebEnvConfig {
  useMockApi: boolean;
  apiBaseUrl: string;
  mockToken: string;
}

export function getWebEnvConfig(): WebEnvConfig {
  const parsed = envSchema.parse({
    NEXT_PUBLIC_USE_MOCK_API: process.env.NEXT_PUBLIC_USE_MOCK_API,
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
    NEXT_PUBLIC_MOCK_TOKEN: process.env.NEXT_PUBLIC_MOCK_TOKEN,
  });

  const useMockApi = parsed.NEXT_PUBLIC_USE_MOCK_API === "true";

  return {
    useMockApi,
    apiBaseUrl:
      parsed.NEXT_PUBLIC_API_BASE_URL ??
      (useMockApi ? MOCK_BASE_URL : "http://localhost:3001/api/v1"),
    mockToken: parsed.NEXT_PUBLIC_MOCK_TOKEN,
  };
}

