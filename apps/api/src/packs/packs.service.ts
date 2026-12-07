import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Injectable } from "@nestjs/common";
import { z } from "zod";
import type { Prisma } from "../../prisma/generated/client.js";
import { Database } from "../auth/database.js";
import { pageOf, readCursor, uuid } from "../http/pagination.js";
import type { pageQuery } from "../http/pagination.js";
import { notFound, publicMedia, publicSign } from "../signs/published-content.js";
import { packAssets, packModel, pilotModelVersion } from "./pack-manifest.js";

export const fixtureFile = z.enum(["pilot-manifest.json", "pilot-projection.json", "pilot-labels.json", "pilot-golden.json"]);
const namespace = "packs-v1";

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
    return pageOf(packs, limit, namespace, ({ id, revisions }) => ({
      pack_id: id, revision: revisions[0].revision, bytes: packAssets(mediaForPack(revisions[0])).bytes,
    }), row => row.id);
  }

  async manifest(packId: string, revision: number | undefined) {
    const now = new Date();
    const pack = await this.database.packRevision.findFirst({
      where: { pack_id: packId, revision, published_at: { lte: now } },
      orderBy: { revision: "desc" }, include: packContents(now),
    });
    if (!pack) return notFound();
    const { assets, bytes } = packAssets(mediaForPack(pack));
    return { pack_id: packId, revision: pack.revision, bytes, assets, model_manifest: packModel(packId, pack.model).descriptor };
  }

  async readFixture(packId: string, version: string, file: z.infer<typeof fixtureFile>) {
    if (version !== pilotModelVersion) return notFound();
    const pack = await this.database.packRevision.findFirst({
      where: { pack_id: packId, model_version: version, published_at: { lte: new Date() } }, include: { model: true },
    });
    if (!pack) return notFound();
    const { manifest, descriptor } = packModel(packId, pack.model);
    if (!descriptor.fixture_only) return notFound();
    const metadata = [manifest.artifact, manifest.label_map, manifest.golden].find(asset => asset.uri === file);
    if (file !== "pilot-manifest.json" && !metadata) return notFound();
    const data = await readFile(new URL(import.meta.resolve("@signbridge/ml-contract/fixtures/" + file)));
    const digest = createHash("sha256").update(data).digest("hex");
    if (digest !== (metadata?.sha256 ?? pack.model.manifest_hash) || (metadata && metadata.bytes !== data.length)) {
      throw new Error("Pack fixture failed integrity verification");
    }
    return data;
  }
}
