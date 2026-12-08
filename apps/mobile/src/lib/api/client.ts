import { createClient, type ClientOptions } from "@signbridge/api-sdk";
import { getMobileEnvConfig } from "@/lib/env";
import { createResilientFetch } from "@/lib/api/resilient-fetch";

export type SignBridgeMobileClient = ReturnType<typeof createClient>;

export interface CreateMobileClientOptions {
  baseUrl?: string;
  token?: () => string | null | Promise<string | null>;
  refreshToken?: () => Promise<string | null>;
  onSessionExpired?: () => void;
  fetch?: ClientOptions["fetch"];
  maxTransientRetries?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export function createMobileApiClient(
  options: CreateMobileClientOptions = {},
): SignBridgeMobileClient {
  const env = getMobileEnvConfig();
  const baseUrl = options.baseUrl ?? env.apiBaseUrl;
  const tokenProvider =
    options.token ?? (() => (env.useMockApi ? env.mockToken : null));

  const wrappedFetch = createResilientFetch({
    baseFetch: options.fetch,
    refreshToken: options.refreshToken,
    onSessionExpired: options.onSessionExpired,
    maxTransientRetries: options.maxTransientRetries,
    baseDelayMs: options.baseDelayMs,
    sleep: options.sleep,
  });

  return createClient({
    baseUrl,
    token: tokenProvider,
    fetch: wrappedFetch,
  });
}

