import { createClient, type ClientOptions } from "@signbridge/api-sdk";
import { getWebEnvConfig } from "@/lib/env";

export type SignBridgeClient = ReturnType<typeof createClient>;

export interface CreateWebClientOptions {
  baseUrl?: string;
  token?: () => string | null | Promise<string | null>;
  fetch?: ClientOptions["fetch"];
}

export function createWebApiClient(
  options: CreateWebClientOptions = {},
): SignBridgeClient {
  const env = getWebEnvConfig();
  const baseUrl = options.baseUrl ?? env.apiBaseUrl;
  const tokenProvider =
    options.token ?? (() => (env.useMockApi ? env.mockToken : null));

  return createClient({
    baseUrl,
    token: tokenProvider,
    fetch: options.fetch,
  });
}

