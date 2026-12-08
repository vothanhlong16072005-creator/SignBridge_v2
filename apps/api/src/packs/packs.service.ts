import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { Injectable } from "@nestjs/common";
import { z } from "zod";
import type { Prisma } from "../../prisma/generated/client.js";
import { Database } from "../auth/database.js";
import { readConfig } from "../config.js";
import { pageOf, readCursor, uuid } from "../http/pagination.js";
import type { pageQuery } from "../http/pagination.js";
import { notFound, publicMedia, publicSign } from "../signs/published-content.js";
import { openArtifact, sha256 } from "./artifact-file.js";
import { readBundleFile } from "./model-bundle.js";
import { packAssets, packModel, pilotModelVersion } from "./pack-manifest.js";
import { distributableAsset, localAssetUri, readSnapshot, visibleManifest } from "./pack-snapshot.js";

export const fixtureFile = z.enum(["pilot-manifest.json", "pilot-projection.json", "pilot-labels.json", "pilot-golden.json"]);
const namespace = "packs-v1";
const mime = new Map(Object.entries({
  ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".avif": "image/avif", ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
}));

function packContents(now: Date) {
  return {
    model: true,
    lessons: {
      where: { lesson: { published_at: { lte: now } } },
      include: {
        lesson: {
          include: {
            steps: {
              where: { sign: publicSign },
              select: { sign: { select: { published: { select: { media: publicMedia } } } } },
            },
          },
        },
      },
    },
  } satisfies Prisma.PackRevisionInclude;
}

type PackContent = Prisma.PackRevisionGetPayload<{ include: ReturnType<typeof packContents> }>;

function mediaForPack(pack: PackContent) {
  return pack.lessons.flatMap(({ lesson }) =>
    lesson.steps.flatMap(({ sign }) => sign.published?.media.map(item => item.asset) ?? []));
}

@Injectable()
export class PacksService {
  constructor(private readonly database: Database) {}

  async list({ cursor, limit }: z.infer<typeof pageQuery>) {
    const after = readCursor(cursor, namespace, uuid);
    const now = new Date();
    const publicRevision = { published_at: { lte: now } };
    const packs = await this.database.pack.findMany({
      where: { id: after ? { gt: after } : undefined, revisions: { some: publicRevision } },
      orderBy: { id: "asc" }, take: limit + 1,
      include: {
        revisions: { where: publicRevision, orderBy: { revision: "desc" }, take: 1, include: packContents(now) },
      },
    });
    const page = pageOf(packs, limit, namespace, row => row.revisions[0], row => row.id);
    const items = await Promise.all(page.items.map(async pack => ({
      pack_id: pack.pack_id, revision: pack.revision, bytes: (await this.packManifest(pack)).bytes,
    })));
    return { items, next_cursor: page.next_cursor };
  }

  async manifest(packId: string, revision: number | undefined) {
    const now = new Date();
    const pack = await this.database.packRevision.findFirst({
      where: { pack_id: packId, revision, published_at: { lte: now } },
      orderBy: { revision: "desc" }, include: packContents(now),
    });
    if (!pack) return notFound();
    return this.packManifest(pack);
  }

  private async packManifest(pack: PackContent) {
    if (pack.manifest_snapshot !== null) return visibleManifest(this.database, readSnapshot(pack));
    const { assets, bytes } = packAssets(mediaForPack(pack));
    return {
      pack_id: pack.pack_id, revision: pack.revision, bytes, assets, model_manifest: packModel(pack.pack_id, pack.model).descriptor,
    };
  }

  async readMedia(packId: string, revision: number, id: string) {
    const pack = await this.database.packRevision.findFirst({
      where: { pack_id: packId, revision, published_at: { lte: new Date() } },
    });
    if (!pack || pack.manifest_snapshot === null) return notFound();
    const entry = readSnapshot(pack).media.find(item => item.id === id && item.uri === localAssetUri(packId, revision, id));
    if (!entry) return notFound();
    const asset = await this.database.mediaAsset.findFirst({ where: { id, ...distributableAsset } });
    if (!asset || asset.sha256 !== entry.sha256) return notFound();
    const object = await openArtifact(readConfig().MEDIA_OBJECT_ROOT, asset.object_key);
    if (object.bytes !== entry.bytes) {
      await object.file.close();
      throw new Error("Media size differs from the published pack");
    }
    return { file: object.file.createReadStream(), bytes: entry.bytes, sha256: entry.sha256,
      type: mime.get(extname(asset.object_key).toLowerCase()) ?? "application/octet-stream" };
  }

  async readModelFile(packId: string, version: string, file: string) {
    const pack = await this.database.packRevision.findFirst({
      where: { pack_id: packId, model_version: version, published_at: { lte: new Date() } }, include: { model: true },
    });
    if (!pack) return notFound();
    if (pack.model.runtime_bundle) return readBundleFile(version, pack.model.runtime_bundle, file);
    if (version !== pilotModelVersion || !fixtureFile.safeParse(file).success) return notFound();
    const { manifest, descriptor } = packModel(packId, pack.model);
    if (!descriptor.fixture_only) return notFound();
    const metadata = [manifest.artifact, manifest.label_map, manifest.golden].find(asset => asset.uri === file);
    if (file !== "pilot-manifest.json" && !metadata) return notFound();
    const data = await readFile(new URL(import.meta.resolve("@signbridge/ml-contract/fixtures/" + file)));
    const digest = sha256(data);
    if (digest !== (metadata?.sha256 ?? pack.model.manifest_hash) || (metadata && metadata.bytes !== data.length)) {
      throw new Error("Pack fixture failed integrity verification");
    }
    return data;
  }
}
