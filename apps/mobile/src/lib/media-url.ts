import type { z } from "zod";
import type { contracts } from "@signbridge/api-sdk";
import { resolveRemoteUri } from "@/storage/pack-downloader";

type Asset = z.infer<typeof contracts.asset>;

export function resolveMobilePlaybackUrl(
  media: Pick<Asset, "url" | "object_key"> | null | undefined,
  apiBaseUrl: string,
): string | null {
  if (!media) return null;
  if (media.url) return resolveRemoteUri(media.url, apiBaseUrl);
  return media.object_key;
}

