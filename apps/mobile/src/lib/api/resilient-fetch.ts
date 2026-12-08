import type { ClientOptions } from "@signbridge/api-sdk";

export interface ResilientFetchOptions {
  baseFetch?: ClientOptions["fetch"];
  refreshToken?: () => Promise<string | null>;
  onSessionExpired?: () => void;
  maxTransientRetries?: number;
  baseDelayMs?: number;
  maxRetryAfterMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_BASE_DELAY_MS = 300;
const DEFAULT_MAX_RETRY_AFTER_MS = 10_000;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseRetryAfterMs(
  headerValue: string | null,
  fallbackMs: number,
  maxDelayMs = DEFAULT_MAX_RETRY_AFTER_MS,
): number {
  if (!headerValue) return fallbackMs;
  const trimmed = headerValue.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (Number.isFinite(seconds) && seconds >= 0) {
      return Math.min(Math.round(seconds * 1000), maxDelayMs);
    }
  }
  const targetMs = Date.parse(trimmed);
  if (!Number.isNaN(targetMs)) {
    return Math.min(Math.max(0, targetMs - Date.now()), maxDelayMs);
  }
  return fallbackMs;
}

function cloneInitWithBearer(
  init: RequestInit | undefined,
  token: string,
): RequestInit {
  const headers = new Headers(init?.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return { ...init, headers };
}

/**
 * Resilient fetch for mobile API calls:
 * - Force-refreshes token & retries once on 401.
 * - Retries 429 / 503 with Retry-After or exponential backoff.
 */
export function createResilientFetch(
  options: ResilientFetchOptions = {},
): NonNullable<ClientOptions["fetch"]> {
  const baseFetch = options.baseFetch ?? fetch;
  const maxRetries = options.maxTransientRetries ?? DEFAULT_MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const maxRetryAfterMs =
    options.maxRetryAfterMs ?? DEFAULT_MAX_RETRY_AFTER_MS;
  const sleep = options.sleep ?? defaultSleep;

  return async (input: RequestInfo | URL, init?: RequestInit) => {
    let currentInit = init;
    let refreshedOnce = false;
    let transientAttempt = 0;

    while (true) {
      const response = await baseFetch(input, currentInit);

      if (response.status === 401) {
        if (!refreshedOnce && options.refreshToken) {
          refreshedOnce = true;
          const nextToken = await options.refreshToken().catch(() => null);
          if (nextToken) {
            currentInit = cloneInitWithBearer(currentInit, nextToken);
            continue;
          }
        }
        options.onSessionExpired?.();
        return response;
      }

      if (
        (response.status === 429 || response.status === 503) &&
        transientAttempt < maxRetries
      ) {
        const backoffMs = baseDelayMs * Math.pow(2, transientAttempt);
        const delayMs = parseRetryAfterMs(
          response.headers.get("Retry-After"),
          backoffMs,
          maxRetryAfterMs,
        );
        transientAttempt += 1;
        await sleep(delayMs);
        continue;
      }

      return response;
    }
  };
}

