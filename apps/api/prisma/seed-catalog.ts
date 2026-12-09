import "dotenv/config";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { pilotSigns } from "@signbridge/api-sdk/mock";
import { labelMapSchema, modelManifestSchema } from "@signbridge/ml-contract";
import { PrismaClient, type StepKind } from "./generated/client.js";
import {
  CATALOG_EDITOR_ID,
  CATALOG_EXTRA_SIGNS,
  CATALOG_LESSONS,
  CATALOG_REVIEWER_ID,
  PILOT_VIDEO_FILES,
} from "./catalog-data.js";
import { normalizeSearch } from "./search-text.js";

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const fixture = (file: string) =>
  readFileSync(fileURLToPath(import.meta.resolve("@signbridge/ml-contract/fixtures/" + file)));

export interface SeedCatalogOptions {
  videoDir?: string;
  mediaRoot?: string;
}

function findWorkspaceRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    dir = path.dirname(dir);
  }
  return process.cwd();
}

export async function seedCatalog(prisma: PrismaClient, options: SeedCatalogOptions = {}) {
  const workspaceRoot = findWorkspaceRoot();
  const defaultVideoDir = path.resolve(workspaceRoot, "../2SignBridgeApp/assets/extracted_videos");
  const defaultMediaRoot = path.resolve(workspaceRoot, "apps/api", process.env.MEDIA_OBJECT_ROOT || "storage/media");
  const videoDir = options.videoDir ?? (process.env.V1_VIDEO_DIR || defaultVideoDir);
  const mediaRoot = options.mediaRoot ?? defaultMediaRoot;
  const hasVideos = existsSync(videoDir);
  if (hasVideos) {
    mkdirSync(path.join(mediaRoot, "wlasl"), { recursive: true });
  }

  const labelBytes = fixture("pilot-labels.json");
  const manifestBytes = fixture("pilot-manifest.json");
  const labels = labelMapSchema.parse(JSON.parse(labelBytes.toString("utf8")));
  const manifest = modelManifestSchema.parse(JSON.parse(manifestBytes.toString("utf8")));
  const publishedAt = new Date("2026-12-09T00:00:00.000Z");

  return await prisma.$transaction(
    async tx => {
      await tx.user.upsert({
        where: { id: CATALOG_EDITOR_ID },
        update: {},
        create: {
          id: CATALOG_EDITOR_ID,
          auth_subject: "signbridge-pilot-editor",
          display_name: "Pilot Editor",
          role: "editor",
        },
      });
      await tx.user.upsert({
        where: { id: CATALOG_REVIEWER_ID },
        update: {},
        create: {
          id: CATALOG_REVIEWER_ID,
          auth_subject: "signbridge-pilot-reviewer",
          display_name: "Pilot Reviewer",
          role: "reviewer",
        },
      });
      await tx.modelVersion.upsert({
        where: { version: manifest.version },
        update: {},
        create: {
          version: manifest.version,
          role: "practice",
          manifest_hash: sha256(manifestBytes),
          manifest,
        },
      });

      const signIdByGloss = new Map<string, string>();
      for (const [labelIndex, glossName] of labels.entries()) {
        const pilot = pilotSigns.find(s => s.gloss === glossName);
        if (!pilot) continue;
        signIdByGloss.set(pilot.gloss, pilot.id);
        const norm = normalizeSearch(`${pilot.gloss} ${pilot.meaning_vi}`);
        await tx.sign.upsert({
          where: { id: pilot.id },
          update: {},
          create: {
            id: pilot.id,
            gloss: pilot.gloss,
            meaning_vi: pilot.meaning_vi,
            topic: pilot.topic,
            normalized_search: norm,
            status: "published",
            last_edited_by: CATALOG_EDITOR_ID,
          },
        });
        await tx.signRevision.upsert({
          where: { sign_id_revision: { sign_id: pilot.id, revision: 1 } },
          update: {},
          create: {
            sign_id: pilot.id,
            revision: 1,
            gloss: pilot.gloss,
            meaning_vi: pilot.meaning_vi,
            topic: pilot.topic,
            normalized_search: norm,
            instructions_vi: pilot.instructions_vi,
            status: "published",
            last_edited_by: CATALOG_EDITOR_ID,
            reviewer: CATALOG_REVIEWER_ID,
            reviewed_at: publishedAt,
          },
        });
        await tx.sign.updateMany({
          where: { id: pilot.id, published_revision: null },
          data: { published_revision: 1 },
        });
        await tx.modelLabel.upsert({
          where: { version_label_index: { version: manifest.version, label_index: labelIndex } },
          update: {},
          create: { version: manifest.version, label_index: labelIndex, sign_id: pilot.id },
        });
      }

      for (const spec of CATALOG_EXTRA_SIGNS) {
        signIdByGloss.set(spec.gloss, spec.id);
        const norm = normalizeSearch(`${spec.gloss} ${spec.meaning_vi} ${spec.aliases.join(" ")}`);
        await tx.sign.upsert({
          where: { id: spec.id },
          update: {
            meaning_vi: spec.meaning_vi,
            topic: spec.topic,
            normalized_search: norm,
          },
          create: {
            id: spec.id,
            gloss: spec.gloss,
            meaning_vi: spec.meaning_vi,
            topic: spec.topic,
            normalized_search: norm,
            status: "published",
            last_edited_by: CATALOG_EDITOR_ID,
          },
        });
        await tx.signRevision.upsert({
          where: { sign_id_revision: { sign_id: spec.id, revision: 1 } },
          update: {
            meaning_vi: spec.meaning_vi,
            topic: spec.topic,
            normalized_search: norm,
            instructions_vi: spec.instructions_vi,
          },
          create: {
            sign_id: spec.id,
            revision: 1,
            gloss: spec.gloss,
            meaning_vi: spec.meaning_vi,
            topic: spec.topic,
            normalized_search: norm,
            instructions_vi: spec.instructions_vi,
            status: "published",
            last_edited_by: CATALOG_EDITOR_ID,
            reviewer: CATALOG_REVIEWER_ID,
            reviewed_at: publishedAt,
          },
        });
        await tx.sign.updateMany({
          where: { id: spec.id, published_revision: null },
          data: { published_revision: 1 },
        });
        for (const aliasText of [spec.meaning_vi, ...spec.aliases]) {
          const normalized_alias = normalizeSearch(aliasText);
          if (!normalized_alias) continue;
          const aliasKey = { sign_id: spec.id, locale: "vi", normalized_alias };
          await tx.signAlias.upsert({
            where: { sign_id_locale_normalized_alias: aliasKey },
            update: {},
            create: aliasKey,
          });
        }
      }

      // Attach available v1 WLASL mp4 assets idempotently (for both Pilot overlap & extra signs).
      let attachedVideos = 0;
      const attachVideo = async (sign_id: string, gloss: string, fileName: string) => {
        if (!hasVideos) return;
        const src = path.join(videoDir, fileName);
        if (!existsSync(src)) return;
        const object_key = `wlasl/${fileName}`;
        const dest = path.join(mediaRoot, "wlasl", fileName);
        copyFileSync(src, dest);
        const bytesData = readFileSync(dest);
        const digest = sha256(bytesData);

        const existing = await tx.mediaAsset.findFirst({
          where: { sign_id, object_key },
          select: { id: true },
        });
        const asset = existing
          ? await tx.mediaAsset.update({
              where: { id: existing.id },
              data: {
                bytes: BigInt(bytesData.length),
                sha256: digest,
                revoked_at: null,
                reviewer: CATALOG_REVIEWER_ID,
                reviewed_at: publishedAt,
              },
            })
          : await tx.mediaAsset.create({
              data: {
                sign_id,
                kind: "video",
                variant_label: "default",
                is_primary: true,
                object_key,
                bytes: BigInt(bytesData.length),
                sha256: digest,
                source: "WLASL_v0.3 (SignBridge v1)",
                rights_scope: "academic_research_local",
                reviewer: CATALOG_REVIEWER_ID,
                reviewed_at: publishedAt,
              },
            });

        const signRow = await tx.sign.findUnique({
          where: { id: sign_id },
          select: { published_revision: true, revision: true },
        });
        const targetRev = signRow?.published_revision ?? signRow?.revision ?? 1;
        await tx.signRevisionMedia.upsert({
          where: { sign_id_revision_asset_id: { sign_id, revision: targetRev, asset_id: asset.id } },
          update: { is_primary: true },
          create: {
            sign_id,
            revision: targetRev,
            asset_id: asset.id,
            variant_label: "default",
            is_primary: true,
            kind: "video",
          },
        });
        attachedVideos += 1;
        void gloss;
      };

      for (const [gloss, fileName] of PILOT_VIDEO_FILES) {
        const id = signIdByGloss.get(gloss);
        if (id) await attachVideo(id, gloss, fileName);
      }
      for (const spec of CATALOG_EXTRA_SIGNS) {
        if (spec.v1VideoFile) await attachVideo(spec.id, spec.gloss, spec.v1VideoFile);
      }

      // Seed 7 progressive lessons + packs
      for (const lesson of CATALOG_LESSONS) {
        await tx.lesson.upsert({ where: { id: lesson.id }, update: {}, create: { id: lesson.id } });
        await tx.lessonRevision.upsert({
          where: { lesson_id_revision: { lesson_id: lesson.id, revision: 1 } },
          update: { title: lesson.title, published_at: publishedAt },
          create: {
            lesson_id: lesson.id,
            revision: 1,
            title: lesson.title,
            published_at: publishedAt,
            minimum_model_version: manifest.version,
          },
        });
        let position = 0;
        for (const gloss of lesson.glosses) {
          const sid = signIdByGloss.get(gloss);
          if (!sid) continue;
          for (const kind of ["watch", "recall"] as readonly StepKind[]) {
            await tx.lessonStep.upsert({
              where: { lesson_id_revision_position: { lesson_id: lesson.id, revision: 1, position } },
              update: { sign_id: sid, kind },
              create: { lesson_id: lesson.id, revision: 1, position, sign_id: sid, kind },
            });
            position += 1;
          }
        }
        await tx.pack.upsert({ where: { id: lesson.packId }, update: {}, create: { id: lesson.packId } });
        const packMeta = { pack_id: lesson.packId, revision: 1, lesson_id: lesson.id };
        await tx.packRevision.upsert({
          where: { pack_id_revision: { pack_id: lesson.packId, revision: 1 } },
          update: {},
          create: {
            pack_id: lesson.packId,
            revision: 1,
            published_at: publishedAt,
            bytes: BigInt(0),
            model_version: manifest.version,
            manifest_key: `packs/${lesson.packId}/1/manifest.json`,
            sha256: sha256(JSON.stringify(packMeta)),
          },
        });
        await tx.packLesson.upsert({
          where: { lesson_id_lesson_revision: { lesson_id: lesson.id, lesson_revision: 1 } },
          update: {},
          create: {
            pack_id: lesson.packId,
            pack_revision: 1,
            lesson_id: lesson.id,
            lesson_revision: 1,
          },
        });
      }

      return { totalSigns: signIdByGloss.size, lessons: CATALOG_LESSONS.length, attachedVideos };
    },
    { timeout: 60_000 },
  );
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isCli) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    await seedCatalog(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

