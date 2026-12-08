import { createHash } from "node:crypto";
import { contracts } from "@signbridge/api-sdk";
import { z } from "zod";
import type { Database } from "../auth/database.js";
import { readConfig } from "../config.js";
import { ApiError } from "../http/api-error.js";
import { mediaUrl, notFound, publicMedia, publicSign } from "../signs/published-content.js";
import { openArtifact, sha256 } from "./artifact-file.js";
import { packAssets, packModel } from "./pack-manifest.js";

const lessonRef = z.object({ lesson_id: z.uuid(), revision: z.int().positive() });
const snapshotMedia = z.object({
  id: z.uuid(),
  uri: z.string().min(1),
  bytes: z.int().nonnegative(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
const snapshotSchema = z.object({
  manifest: contracts.packManifest,
  media: z.array(snapshotMedia),
  lessons: z.array(lessonRef),
});

export type LessonRef = z.infer<typeof lessonRef>;
export type SnapshotMedia = z.infer<typeof snapshotMedia>;

export const distributableAsset = { ...publicMedia.where.asset, sign: publicSign };
export const localAssetUri = (packId: string, revision: number, assetId: string) =>
  `/api/v1/packs/${packId}/revisions/${revision}/assets/${assetId}`;

function manifestAssets(media: SnapshotMedia[]) {
  return packAssets(media.map(item => ({ ...item, object_key: "", bytes: BigInt(item.bytes) })));
}

export function readSnapshot(pack: { manifest_snapshot: unknown; sha256: string; bytes: bigint }) {
  const snapshot = snapshotSchema.parse(pack.manifest_snapshot);
  const { manifest } = snapshot;
  const { assets, bytes } = manifestAssets(snapshot.media);
  if (pack.sha256 !== sha256(JSON.stringify(manifest)) || pack.bytes !== BigInt(manifest.bytes)
      || bytes !== manifest.bytes || JSON.stringify(assets) !== JSON.stringify(manifest.assets)) {
    throw new Error("Pack snapshot metadata failed integrity verification");
  }
  return snapshot;
}

export async function visibleManifest(database: Database, snapshot: ReturnType<typeof readSnapshot>) {
  const published = await database.mediaAsset.findMany({
    where: { ...distributableAsset, id: { in: snapshot.media.map(item => item.id) } },
    select: { id: true },
  });
  const ids = new Set(published.map(item => item.id));
  return { ...snapshot.manifest, ...manifestAssets(snapshot.media.filter(item => ids.has(item.id))) };
}

async function validateLocalMedia(root: string, key: string, expected: SnapshotMedia) {
  const { file, bytes } = await openArtifact(root, key);
  try {
    if (bytes !== expected.bytes) throw new Error("Media size does not match CMS metadata");
    const hash = createHash("sha256");
    for await (const chunk of file.createReadStream({ autoClose: false })) hash.update(chunk);
    if (hash.digest("hex") !== expected.sha256) throw new Error("Media digest does not match CMS metadata");
  } finally {
    await file.close();
  }
}

export async function buildPack(database: Database, packId: string, modelVersion: string, lessonRefs: LessonRef[]) {
  const selected = z.array(lessonRef).min(1).max(100).parse(lessonRefs);
  const refs = selected.map(lesson => lesson.lesson_id + ":" + lesson.revision);
  if (new Set(refs).size !== refs.length) throw new Error("Duplicate lesson revision");
  const { MEDIA_OBJECT_ROOT } = readConfig();

  return database.$transaction(async tx => {
    await tx.$executeRaw`INSERT INTO packs (id) VALUES (${packId}::uuid) ON CONFLICT (id) DO NOTHING`;
    await tx.$queryRaw`SELECT id FROM packs WHERE id = ${packId}::uuid FOR NO KEY UPDATE`;
    const previous = await tx.packRevision.findFirst({ where: { pack_id: packId }, orderBy: { revision: "desc" } });
    const revision = (previous?.revision ?? 0) + 1;
    const now = new Date();
    const model = await tx.modelVersion.findUnique({ where: { version: modelVersion } });
    if (!model || model.role !== "practice") return notFound();
    const lessons = await tx.lessonRevision.findMany({
      where: { OR: selected, published_at: { lte: now } },
      orderBy: [{ lesson_id: "asc" }, { revision: "asc" }],
      include: { pack: true, steps: {
        where: { sign: publicSign },
        select: { sign: { select: { published: { select: { media: publicMedia } } } } },
      } },
    });
    if (lessons.length !== refs.length) {
      throw new ApiError(409, "PACK_LESSON_UNAVAILABLE", "Every pack lesson revision must be published");
    }
    if (lessons.some(lesson => lesson.pack && lesson.pack.pack_id !== packId)) {
      throw new ApiError(409, "PACK_LESSON_CONFLICT", "A selected lesson belongs to another pack");
    }
    const assets = new Map(lessons.flatMap(lesson => lesson.steps).flatMap(({ sign }) =>
      (sign.published?.media ?? []).map(({ asset }) => [asset.id, asset] as const)));
    const media = await Promise.all([...assets.values()].map(async asset => {
      const external = mediaUrl(asset.object_key);
      const item = snapshotMedia.parse({ id: asset.id, uri: external ?? localAssetUri(packId, revision, asset.id),
        bytes: Number(asset.bytes), sha256: asset.sha256 });
      if (!external) await validateLocalMedia(MEDIA_OBJECT_ROOT, asset.object_key, item);
      return item;
    }));
    const manifest = contracts.packManifest.parse({
      pack_id: packId, revision, ...manifestAssets(media), model_manifest: packModel(packId, model).descriptor,
    });
    const manifestSha = sha256(JSON.stringify(manifest));
    await tx.packRevision.create({ data: {
      pack_id: packId, revision, published_at: now, model_version: modelVersion, bytes: BigInt(manifest.bytes),
      manifest_key: `packs/${packId}/${revision}/manifest.json`, sha256: manifestSha,
      manifest_snapshot: {
        manifest, media, lessons: lessons.map(({ lesson_id, revision }) => ({ lesson_id, revision })),
      },
    } });
    const anchors = lessons.filter(lesson => !lesson.pack).map(lesson => ({
      pack_id: packId, pack_revision: revision, lesson_id: lesson.lesson_id, lesson_revision: lesson.revision,
    }));
    if (anchors.length) await tx.packLesson.createMany({ data: anchors });
    return { ...manifest, sha256: manifestSha };
  }, { timeout: 120_000 });
}
