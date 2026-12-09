import type { z } from "zod";
import type { contracts } from "@signbridge/api-sdk";

type Asset = z.infer<typeof contracts.asset>;

export function resolvePlaybackUrl(
  mediaOrPath: Pick<Asset, "url" | "object_key"> | string | null | undefined,
  apiBaseUrl: string,
): string | null {
  if (!mediaOrPath) return null;
  const raw =
    typeof mediaOrPath === "string"
      ? mediaOrPath
      : mediaOrPath.url ?? mediaOrPath.object_key;
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("/api/v1/")) {
    const origin = apiBaseUrl.replace(/\/api\/v1\/?$/, "");
    return `${origin}${raw}`;
  }
  return raw;
}

