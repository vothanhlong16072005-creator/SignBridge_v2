import { Injectable } from "@nestjs/common";
import type { z } from "zod";
import type { MediaAsset, Prisma, SignRevision } from "../../prisma/generated/client.js";
import { normalizeSearch } from "../../prisma/search-text.js";
import { Database } from "../auth/database.js";
import type { UserId } from "../auth/identity.js";
import { ApiError } from "../http/api-error.js";
import { pageOf, readCursor, uuid } from "../http/pagination.js";
import { notFound } from "../signs/published-content.js";
import type { addMediaInput, draftInput, patchDraft, patchMedia, staffSignsQuery } from "./staff-input.js";

type Tx = Prisma.TransactionClient;
type DraftText = z.infer<typeof draftInput>;
type MediaLink = Pick<MediaAsset, "kind" | "variant_label" | "is_primary"> & { asset_id: string };

function textFields(body: DraftText) {
  const { gloss, meaning_vi, topic } = body;
  return { gloss, meaning_vi, topic, normalized_search: normalizeSearch(gloss + " " + meaning_vi) };
}

function mediaResult(asset: MediaAsset, revision?: number, link?: Pick<MediaAsset, "kind" | "variant_label" | "is_primary">) {
  const { id, sign_id, object_key, source, rights_scope, sha256, bytes, revoked_at, revoke_reason } = asset;
  const kind = link?.kind ?? asset.kind;
  const variant_label = link?.variant_label ?? asset.variant_label;
  const is_primary = link?.is_primary ?? asset.is_primary;
  return { id, sign_id, kind, variant_label, is_primary, object_key, source, rights_scope, sha256,
    bytes: Number(bytes), revoked_at: revoked_at?.toISOString() ?? null, revoke_reason, revision };
}

const staffNamespace = "staff-signs-v1";

function toStaffSignItem(
  sign: {
    id: string;
    gloss: string;
    meaning_vi: string;
    topic: string;
    status: string;
    revision: number;
    last_edited_by: string;
    revisions: Array<{
      instructions_vi: string;
      last_edited_by: string;
      gloss: string;
      meaning_vi: string;
      topic: string;
      status: string;
      media: Array<{ kind: MediaAsset["kind"]; variant_label: string; is_primary: boolean; asset: MediaAsset }>;
    }>;
  },
) {
  const current = sign.revisions[0];
  return {
    id: sign.id,
    gloss: current?.gloss ?? sign.gloss,
    meaning_vi: current?.meaning_vi ?? sign.meaning_vi,
    topic: current?.topic ?? sign.topic,
    status: current?.status ?? sign.status,
    revision: sign.revision,
    instructions_vi: current?.instructions_vi ?? "",
    last_edited_by: current?.last_edited_by ?? sign.last_edited_by,
    media: (current?.media ?? []).map(link => mediaResult(link.asset, undefined, link)),
  };
}

function conflict() {
  return new ApiError(409, "REVISION_CONFLICT", "The sign revision has changed");
}

async function currentRevision(tx: Tx, signId: string, expected?: number) {
  await tx.$queryRaw`SELECT id FROM signs WHERE id = ${signId}::uuid FOR NO KEY UPDATE`;
  const sign = await tx.sign.findUnique({ where: { id: signId } });
  if (!sign || sign.status === "retired") return notFound();
  if (expected !== undefined && sign.revision !== expected) throw conflict();
  const current = await tx.signRevision.findUniqueOrThrow({
    where: { sign_id_revision: { sign_id: signId, revision: sign.revision } },
    include: { media: {
      where: { asset: { revoked_at: null } },
      select: { asset_id: true, kind: true, variant_label: true, is_primary: true },
    } },
  });
  return { sign, current };
}

async function writeDraft(
  tx: Tx, userId: UserId, current: SignRevision, body: DraftText, links: MediaLink[],
) {
  const { sign_id, revision: prior } = current;
  const revision = prior + 1;
  const fields = { ...textFields(body), last_edited_by: userId };
  await tx.signRevision.create({ data: {
    ...fields, sign_id, revision, instructions_vi: body.instructions_vi,
  } });
  if (links.length) {
    await tx.signRevisionMedia.createMany({ data: links.map(link => ({ ...link, sign_id, revision })) });
  }
  await tx.sign.update({ where: { id: sign_id }, data: { ...fields, revision } });
  return { id: sign_id, revision };
}

function withMediaLink(links: MediaLink[], asset: MediaAsset, replaceId?: string): MediaLink[] {
  const remaining = links.filter(link => link.asset_id !== replaceId);
  const { id, kind, variant_label, is_primary } = asset;
  if (is_primary && remaining.some(link => link.is_primary && link.kind === kind &&
      (kind === "poster" || link.variant_label === variant_label))) {
    throw new ApiError(409, "PRIMARY_MEDIA_CONFLICT", "A primary asset already exists");
  }
  return [...remaining, { asset_id: id, kind, variant_label, is_primary }];
}

async function assertMediaNotRevoked(tx: Tx, signId: string, sha256: string) {
  const revoked = await tx.mediaAsset.findFirst({
    where: { sign_id: signId, sha256, revoked_at: { not: null } }, select: { id: true },
  });
  if (revoked) throw new ApiError(409, "MEDIA_REVOKED", "The media was revoked");
}

@Injectable()
export class StaffService {
  constructor(private readonly database: Database) {}

  async list({ cursor, limit, status }: z.infer<typeof staffSignsQuery>) {
    const after = readCursor(cursor, staffNamespace, uuid);
    const rows = await this.database.sign.findMany({
      where: {
        status,
        id: after ? { gt: after } : undefined,
      },
      orderBy: { id: "asc" },
      take: limit + 1,
      include: {
        revisions: {
          orderBy: { revision: "desc" },
          take: 1,
          include: {
            media: {
              orderBy: { asset_id: "asc" },
              include: { asset: true },
            },
          },
        },
      },
    });
    return pageOf(rows, limit, staffNamespace, toStaffSignItem, row => row.id);
  }

  async detail(id: string) {
    const sign = await this.database.sign.findUnique({
      where: { id },
      include: {
        revisions: {
          orderBy: { revision: "desc" },
          take: 1,
          include: {
            media: {
              orderBy: { asset_id: "asc" },
              include: { asset: true },
            },
          },
        },
      },
    });
    if (!sign) return notFound();
    return toStaffSignItem(sign);
  }

  async create(userId: UserId, body: DraftText) {
    const fields = { ...textFields(body), last_edited_by: userId };
    return this.database.sign.create({
      data: { ...fields, revisions: { create: {
        ...fields, revision: 1, instructions_vi: body.instructions_vi,
      } } },
      select: { id: true, revision: true, status: true },
    });
  }

  async edit(userId: UserId, id: string, body: z.infer<typeof patchDraft>) {
    const { expected_revision, ...changes } = body;
    return this.database.$transaction(async tx => {
      const { current } = await currentRevision(tx, id, expected_revision);
      return writeDraft(tx, userId, current, { ...current, ...changes }, current.media);
    });
  }

  async addMedia(userId: UserId, signId: string, body: z.infer<typeof addMediaInput>) {
    const { expected_revision, bytes, ...fields } = body;
    return this.database.$transaction(async tx => {
      const { current } = await currentRevision(tx, signId, expected_revision);
      await assertMediaNotRevoked(tx, signId, fields.sha256);
      const asset = await tx.mediaAsset.create({ data: { ...fields, sign_id: signId, bytes: BigInt(bytes) } });
      const draft = await writeDraft(tx, userId, current, current, withMediaLink(current.media, asset));
      return mediaResult(asset, draft.revision);
    });
  }

  async editMedia(userId: UserId, id: string, body: z.infer<typeof patchMedia>) {
    const { expected_revision, bytes, ...changes } = body;
    return this.database.$transaction(async tx => {
      const owner = await tx.mediaAsset.findUnique({ where: { id }, select: { sign_id: true } });
      if (!owner) return notFound();
      const { current } = await currentRevision(tx, owner.sign_id, expected_revision);
      if (!current.media.some(link => link.asset_id === id)) return notFound();
      const asset = await tx.mediaAsset.findUniqueOrThrow({ where: { id } });
      const { sign_id, kind, variant_label, is_primary, object_key, source, rights_scope, sha256 } = asset;
      const fields = { kind, variant_label, is_primary, object_key, source, rights_scope, sha256, ...changes,
        bytes: bytes === undefined ? asset.bytes : BigInt(bytes) };
      await assertMediaNotRevoked(tx, sign_id, fields.sha256);
      // A published asset may still be referenced by older sign and pack revisions.
      const edited = asset.reviewed_at
        ? await tx.mediaAsset.create({ data: { ...fields, sign_id } })
        : await tx.mediaAsset.update({ where: { id }, data: fields });
      const draft = await writeDraft(tx, userId, current, current, withMediaLink(current.media, edited, id));
      return mediaResult(edited, draft.revision);
    });
  }

  async publish(userId: UserId, id: string, revision: number) {
    return this.database.$transaction(async tx => {
      const { current } = await currentRevision(tx, id, revision);
      if (current.last_edited_by === userId) throw new ApiError(403, "FORBIDDEN", "A different reviewer is required");
      if (current.status !== "draft") throw conflict();
      const reviewed_at = new Date();
      await tx.mediaAsset.updateMany({
        where: { sign_id: id, id: { in: current.media.map(link => link.asset_id) }, reviewed_at: null, revoked_at: null },
        data: { reviewer: userId, reviewed_at },
      });
      await tx.signRevision.update({
        where: { sign_id_revision: { sign_id: id, revision } },
        data: { status: "published", reviewer: userId, reviewed_at },
      });
      await tx.sign.update({ where: { id }, data: { status: "published", published_revision: revision } });
      return { id, revision };
    });
  }

  async revoke(id: string, reason: string) {
    return this.database.$transaction(async tx => {
      const asset = await tx.mediaAsset.findUnique({ where: { id } });
      if (!asset) return notFound();
      await tx.$queryRaw`SELECT id FROM signs WHERE id = ${asset.sign_id}::uuid FOR NO KEY UPDATE`;
      const current = await tx.mediaAsset.findUniqueOrThrow({ where: { id } });
      if (current.revoked_at) return mediaResult(current);
      const revoked_at = new Date();
      await tx.mediaAsset.updateMany({
        where: { sign_id: current.sign_id, sha256: current.sha256, revoked_at: null },
        data: { revoked_at, revoke_reason: reason },
      });
      return mediaResult({ ...current, revoked_at, revoke_reason: reason });
    });
  }
}
