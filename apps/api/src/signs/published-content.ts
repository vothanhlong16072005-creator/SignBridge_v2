import type { Prisma } from "../../prisma/generated/client.js";
import { readConfig } from "../config.js";
import { ApiError } from "../http/api-error.js";

export const publicSign = {
  status: "published",
  published: { is: { status: "published" } },
} satisfies Prisma.SignWhereInput;

export const publicMedia = {
  where: { asset: { revoked_at: null, reviewed_at: { not: null }, reviewer: { not: null }, rights_scope: { not: "" } } },
  orderBy: { asset_id: "asc" },
  include: { asset: true },
} satisfies Prisma.SignRevisionMediaFindManyArgs;

export const publicSignSelection = {
  id: true,
  published: { include: { media: publicMedia } },
  labels: { where: { model: { role: "practice" } }, select: { label_index: true }, take: 1 },
  aliases: { select: { normalized_alias: true }, orderBy: { normalized_alias: "asc" } },
} satisfies Prisma.SignSelect;

type PublicSign = Prisma.SignGetPayload<{ select: typeof publicSignSelection }>;
type PublicMedia = Prisma.SignRevisionMediaGetPayload<{ include: typeof publicMedia.include }>;

export function mediaUrl(objectKey: string, assetId?: string): string | null {
  if (/^https?:\/\//i.test(objectKey)) return objectKey;
  const config = readConfig();
  const base = config.MEDIA_BASE_URL;
  const segments = objectKey.split("/");
  if (segments.some(segment => !segment || segment === "." || segment === "..")) return null;
  if (base) {
    return base.replace(/\/$/, "") + "/" + segments.map(encodeURIComponent).join("/");
  }
  if (config.MEDIA_OBJECT_ROOT && assetId) {
    return `/api/v1/media/${encodeURIComponent(assetId)}`;
  }
  return null;
}

export function toMedia({ asset, kind, variant_label, is_primary }: PublicMedia) {
  const url = mediaUrl(asset.object_key, asset.id);
  return {
    id: asset.id, sign_id: asset.sign_id, kind, variant_label, is_primary,
    object_key: asset.object_key, source: asset.source, rights_scope: asset.rights_scope, revoked_at: null,
    ...(url !== null && { url }),
  };
}

export function notFound(): never {
  throw new ApiError(404, "NOT_FOUND", "The resource is unavailable");
}

export function signSummary({ id, published, labels, aliases }: PublicSign) {
  if (!published) return notFound();
  const { gloss, meaning_vi, topic, media } = published;
  const poster = media.find(item => item.kind === "poster" && item.is_primary);
  return {
    id, gloss, meaning_vi, topic, poster_url: poster ? mediaUrl(poster.asset.object_key) : null,
    practice_available: labels.length > 0,
    ...(aliases.length && { synonyms: [...new Set(aliases.map(alias => alias.normalized_alias))] }),
  };
}

export function signDetail(sign: PublicSign) {
  if (!sign.published) return notFound();
  const { revision, instructions_vi, media } = sign.published;
  const variants = new Map<string, string[]>();
  for (const item of media) {
    const ids = variants.get(item.variant_label) ?? [];
    ids.push(item.asset_id);
    variants.set(item.variant_label, ids);
  }
  return {
    ...signSummary(sign), content_revision: revision, instructions_vi, media: media.map(toMedia),
    variants: [...variants].map(([variant_label, media_ids]) => ({ variant_label, media_ids })),
  };
}
