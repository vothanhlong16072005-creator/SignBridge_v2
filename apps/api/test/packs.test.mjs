import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { contracts } from "@signbridge/api-sdk";
import { PILOT_PACK_ID } from "@signbridge/api-sdk/mock";
import { modelManifestSchema } from "@signbridge/ml-contract";
import { packAssets, packModel } from "../dist/src/packs/pack-manifest.js";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

const checksum = bytes => createHash("sha256").update(bytes).digest("hex");

test("pack model descriptors resolve to manifests matching the frozen ML schema", () => {
  const payload = JSON.parse(readFileSync(new URL(import.meta.resolve("@signbridge/ml-contract/fixtures/pilot-manifest.json")), "utf8"));
  const { descriptor, manifest } = packModel(PILOT_PACK_ID, { version: payload.version, manifest: payload, manifest_uri: null });
  assert.deepEqual(modelManifestSchema.parse(manifest), payload);
  assert.equal(descriptor.fixture_only, true);
  assert.equal(descriptor.uri, `/api/v1/packs/${PILOT_PACK_ID}/models/${payload.version}/pilot-manifest.json`);
  assert.throws(() => packModel(PILOT_PACK_ID, { version: "different", manifest: payload, manifest_uri: null }));
  const asset = { object_key: "video/example.webm", bytes: 5n, sha256: checksum("video") };
  assert.equal(packAssets([asset, asset]).bytes, 5);
  assert.throws(() => packAssets([asset, { ...asset, bytes: 9n }]));
});

test("pack endpoints serve traced fixture files and omit draft or revoked media", { skip: integrationSkip }, async t => {
  const { database, account, sdk, request } = await integrationApp(t);
  const reviewer = await account("reviewer");
  const now = new Date();
  const pack = await database.pack.create({ data: {} });
  const lesson = await database.lesson.create({ data: {} });
  const signIds = [];
  const packManifestUrl = "/packs/" + pack.id + "/manifest";
  try {
    const fixturePack = await sdk.packManifest(PILOT_PACK_ID, 1);
    const manifestUrl = fixturePack.model_manifest.uri.replace(/^\/api\/v1/, "");
    const modelResponse = await request(manifestUrl);
    assert.equal(modelResponse.status, 200);
    const manifest = modelManifestSchema.parse(await modelResponse.json());
    for (const asset of [manifest.artifact, manifest.label_map, manifest.golden]) {
      const response = await request(manifestUrl.slice(0, manifestUrl.lastIndexOf("/") + 1) + asset.uri);
      assert.equal(response.status, 200);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(bytes.length, asset.bytes);
      assert.equal(checksum(bytes), asset.sha256);
    }
    for (const status of ["published", "draft"]) {
      const data = { gloss: status, meaning_vi: status, topic: "pack-test", normalized_search: status,
        last_edited_by: reviewer.id, status };
      const sign = await database.sign.create({ data });
      signIds.push(sign.id);
      await database.signRevision.create({ data: { ...data, sign_id: sign.id, revision: 1 } });
      if (status === "published") {
        await database.sign.update({ where: { id: sign.id }, data: { published_revision: 1 } });
      }
      for (const [variant_label, revoked_at] of [["standard", null], ["withdrawn", now]]) {
        const object_key = `https://media.example.test/${status}/${variant_label}.webm`;
        const asset = await database.mediaAsset.create({ data: {
          sign_id: sign.id, kind: "video", variant_label, object_key, sha256: checksum(object_key),
          bytes: 25n, source: "Synthetic test metadata", rights_scope: "public", reviewer: reviewer.id,
          reviewed_at: now, revoked_at,
        } });
        await database.signRevisionMedia.create({ data: {
          sign_id: sign.id, revision: 1, asset_id: asset.id, variant_label, kind: "video", is_primary: true,
        } });
      }
    }
    await database.lessonRevision.create({ data: {
      lesson_id: lesson.id, revision: 1, title: "Pack Test", published_at: now, minimum_model_version: manifest.version,
      steps: { create: [0, 1, 2].map(position => ({ position, sign_id: signIds[position === 2 ? 1 : 0], kind: "watch" })) },
    } });
    for (const revision of [1, 2]) {
      await database.packRevision.create({ data: {
        pack_id: pack.id, revision, bytes: 100n, manifest_key: "pack-test", sha256: checksum("pack-test"),
        model_version: manifest.version, published_at: revision === 1 ? now : null,
      } });
    }
    await database.packLesson.create({ data: { pack_id: pack.id, pack_revision: 1, lesson_id: lesson.id, lesson_revision: 1 } });
    const packData = contracts.packManifest.parse(await sdk.packManifest(pack.id));
    assert.equal(packData.revision, 1);
    const uri = "https://media.example.test/published/standard.webm";
    assert.deepEqual(packData.assets, [{ uri, bytes: 25, sha256: checksum(uri) }]);
    assert.equal(packData.bytes, 25);
    assert.equal((await request(packManifestUrl + "?revision=2")).status, 404);
    const first = await sdk.packs({ limit: 1 });
    const second = await sdk.packs({ limit: 1, cursor: first.next_cursor });
    assert.deepEqual(new Set([first.items[0].pack_id, second.items[0].pack_id]), new Set([pack.id, PILOT_PACK_ID]));
    await database.mediaAsset.updateMany({ where: { sign_id: signIds[0], variant_label: "standard" }, data: { revoked_at: now } });
    assert.deepEqual((await sdk.packManifest(pack.id)).assets, []);
    assert.equal((await sdk.packs()).items.find(item => item.pack_id === pack.id).bytes, 0);
  } finally {
    const where = { sign_id: { in: signIds } };
    await database.packLesson.deleteMany({ where: { pack_id: pack.id } });
    await database.packRevision.deleteMany({ where: { pack_id: pack.id } });
    await database.pack.delete({ where: { id: pack.id } });
    await database.lessonStep.deleteMany({ where: { lesson_id: lesson.id } });
    await database.lessonRevision.deleteMany({ where: { lesson_id: lesson.id } });
    await database.lesson.delete({ where: { id: lesson.id } });
    await database.sign.updateMany({ where: { id: { in: signIds } }, data: { published_revision: null } });
    await database.signRevisionMedia.deleteMany({ where });
    await database.mediaAsset.deleteMany({ where });
    await database.signRevision.deleteMany({ where });
    await database.sign.deleteMany({ where: { id: { in: signIds } } });
    await database.user.delete({ where: { id: reviewer.id } });
  }
});
