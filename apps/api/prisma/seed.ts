import "dotenv/config";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import { PILOT_LESSON_ID, PILOT_PACK_ID, pilotSigns } from "@signbridge/api-sdk/mock";
import { labelMapSchema, modelManifestSchema } from "@signbridge/ml-contract";
import { PrismaClient } from "./generated/client.js";
import { normalizeSearch } from "./search-text.js";

const fixture = (file: string) => readFileSync(fileURLToPath(import.meta.resolve("@signbridge/ml-contract/fixtures/" + file)));
const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const editor = "ab100000-0000-4000-8000-000000000003";
const pilotUsers = [
  { id: "ab100000-0000-4000-8000-000000000001", auth_subject: "signbridge-pilot-learner-a", display_name: "Pilot Learner A", role: "learner" },
  { id: "ab100000-0000-4000-8000-000000000002", auth_subject: "signbridge-pilot-learner-b", display_name: "Pilot Learner B", role: "learner" },
  { id: editor, auth_subject: "signbridge-pilot-editor", display_name: "Pilot Editor", role: "editor" },
] as const;

async function seed(prisma: PrismaClient) {
  const labelBytes = fixture("pilot-labels.json");
  const manifestBytes = fixture("pilot-manifest.json");
  const labels = labelMapSchema.parse(JSON.parse(labelBytes.toString("utf8")));
  const manifest = modelManifestSchema.parse(JSON.parse(manifestBytes.toString("utf8")));
  const signs = labels.map(label => pilotSigns.find(sign => sign.gloss === label));
  if (signs.some(sign => sign === undefined) || signs.length !== pilotSigns.length ||
    manifest.output_classes !== labels.length || manifest.label_map.sha256 !== sha256(labelBytes)) {
    throw new Error("Pilot vocabulary does not match the label manifest");
  }
  const published_at = new Date("2026-12-05T00:00:00.000Z");
  const packManifest = { pack_id: PILOT_PACK_ID, revision: 1, bytes: 0, assets: [],
    model_manifest: { version: manifest.version, uri: null, fixture_only: true } };

  await prisma.$transaction(async tx => {
    for (const user of pilotUsers) {
      await tx.user.upsert({ where: { id: user.id }, update: {}, create: user });
    }
    await tx.modelVersion.upsert({
      where: { version: manifest.version }, update: {},
      create: { version: manifest.version, role: "practice", manifest_hash: sha256(manifestBytes), manifest },
    });
    for (const [label_index, sign] of signs.entries()) {
      if (sign === undefined) throw new Error("Pilot label has no sign");
      const { id, gloss, meaning_vi, topic, instructions_vi } = sign;
      const fields = { gloss, meaning_vi, topic, normalized_search: normalizeSearch(gloss + " " + meaning_vi),
        status: "published", last_edited_by: editor } as const;
      await tx.sign.upsert({ where: { id }, update: {}, create: { id, ...fields } });
      await tx.signRevision.upsert({
        where: { sign_id_revision: { sign_id: id, revision: 1 } }, update: {},
        create: { sign_id: id, revision: 1, instructions_vi, ...fields },
      });
      await tx.sign.updateMany({
        where: { id, status: "published", revision: 1, published_revision: null },
        data: { published_revision: 1 },
      });
      const alias = { sign_id: id, locale: "vi", normalized_alias: normalizeSearch(meaning_vi) };
      await tx.signAlias.upsert({ where: { sign_id_locale_normalized_alias: alias }, update: {}, create: alias });
      await tx.modelLabel.upsert({
        where: { version_label_index: { version: manifest.version, label_index } }, update: {},
        create: { version: manifest.version, label_index, sign_id: id },
      });
    }
    const lesson_id = PILOT_LESSON_ID;
    const pack_id = PILOT_PACK_ID;
    await tx.lesson.upsert({ where: { id: lesson_id }, update: {}, create: { id: lesson_id } });
    await tx.lessonRevision.upsert({
      where: { lesson_id_revision: { lesson_id, revision: 1 } }, update: {},
      create: { lesson_id, revision: 1, title: "ASL Pilot", published_at, minimum_model_version: manifest.version },
    });
    for (const [position, sign] of pilotSigns.slice(0, 3).entries()) {
      const key = { lesson_id, revision: 1, position };
      await tx.lessonStep.upsert({
        where: { lesson_id_revision_position: key }, update: {},
        create: { ...key, sign_id: sign.id, kind: "watch" },
      });
    }
    await tx.pack.upsert({ where: { id: pack_id }, update: {}, create: { id: pack_id } });
    await tx.packRevision.upsert({
      where: { pack_id_revision: { pack_id, revision: 1 } }, update: {},
      create: { pack_id, revision: 1, published_at, bytes: 0, model_version: manifest.version,
        manifest_key: `packs/${pack_id}/1/manifest.json`, sha256: sha256(JSON.stringify(packManifest)) },
    });
    await tx.packLesson.upsert({
      where: { lesson_id_lesson_revision: { lesson_id, lesson_revision: 1 } }, update: {},
      create: { pack_id, pack_revision: 1, lesson_id, lesson_revision: 1 },
    });
  }, { timeout: 30_000 });
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
try {
  await seed(prisma);
} finally {
  await prisma.$disconnect();
}
