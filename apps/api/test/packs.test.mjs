import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { contracts } from "@signbridge/api-sdk";
import { PILOT_PACK_ID } from "@signbridge/api-sdk/mock";
import { modelManifestSchema } from "@signbridge/ml-contract";
import { registerBundle } from "../dist/src/packs/model-bundle.js";
import { packAssets, packModel } from "../dist/src/packs/pack-manifest.js";
import { buildPack } from "../dist/src/packs/pack-snapshot.js";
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

test("pack snapshots keep their published bytes and serve verified media and both runtimes", { skip: integrationSkip }, async t => {
  const { database, account, sdk, request, onCleanup } = await integrationApp(t);
  const root = await mkdtemp(join(tmpdir(), "signbridge-pack-"));
  const modelVersion = "asl-practice-baseline-1";
  const files = new Map([["poster.webp", Buffer.from("poster fixture")], ["video.mp4", Buffer.from("video fixture")]]);
  for (const [key, bytes] of files) await writeFile(join(root, key), bytes);
  const settings = {
    MEDIA_BASE_URL: "",
    MEDIA_OBJECT_ROOT: root,
    MODEL_ARTIFACT_ROOT: fileURLToPath(new URL("../../../ml-studio/artifacts", import.meta.url)),
  };
  const before = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  Object.assign(process.env, settings);
  onCleanup(async () => {
    for (const key of Object.keys(settings)) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
    for (const key of files.keys()) await unlink(join(root, key));
    await rmdir(root);
  });

  await registerBundle(database, modelVersion);
  await registerBundle(database, modelVersion);
  const editor = await account("editor");
  const reviewer = await account("reviewer");
  const packId = randomUUID();
  const lessonId = randomUUID();
  const signIds = [];
  onCleanup(async () => {
    const where = { sign_id: { in: signIds } };
    await database.packLesson.deleteMany({ where: { pack_id: packId } });
    await database.packRevision.deleteMany({ where: { pack_id: packId } });
    await database.pack.deleteMany({ where: { id: packId } });
    await database.lessonStep.deleteMany({ where: { lesson_id: lessonId } });
    await database.lessonRevision.deleteMany({ where: { lesson_id: lessonId } });
    await database.lesson.deleteMany({ where: { id: lessonId } });
    await database.sign.updateMany({ where: { id: { in: signIds } }, data: { published_revision: null } });
    await database.signRevisionMedia.deleteMany({ where });
    await database.mediaAsset.deleteMany({ where });
    await database.signRevision.deleteMany({ where });
    await database.sign.deleteMany({ where: { id: { in: signIds } } });
    await database.user.deleteMany({ where: { id: { in: [editor.id, reviewer.id] } } });
  });

  async function createSign(gloss) {
    const sign = await editor.sdk.createSign({ gloss, meaning_vi: gloss, topic: "pack-snapshot" });
    signIds.push(sign.id);
    return sign;
  }
  async function add(sign, key, kind, variant_label = "main") {
    const bytes = files.get(key);
    const response = await editor.request("/staff/signs/" + sign.id + "/media", { method: "POST", body: {
      kind, variant_label, is_primary: true, object_key: key, source: "Pack test fixture",
      rights_scope: "integration", bytes: bytes.length, sha256: checksum(bytes),
    } });
    assert.equal(response.status, 201);
    return response.json();
  }
  const sign = await createSign("PACK FIXTURE");
  const draft = await createSign("PACK DRAFT");
  const poster = await add(sign, "poster.webp", "poster");
  const video = await add(sign, "video.mp4", "video");
  await add(draft, "video.mp4", "video");
  await reviewer.sdk.publishSign(sign.id, video.revision);

  await database.lesson.create({ data: { id: lessonId, revisions: { create: {
    revision: 1, title: "Pack fixture", published_at: new Date(), minimum_model_version: modelVersion,
    steps: { create: signIds.map((id, position) => ({ position, sign_id: id, kind: "watch" })) },
  } } } });
  const lessons = [{ lesson_id: lessonId, revision: 1 }];
  const built = await buildPack(database, packId, modelVersion, lessons);
  assert.equal(built.revision, 1);
  assert.equal(built.model_manifest.fixture_only, true);
  assert.equal(built.assets.length, 2);
  const manifestPath = "/packs/" + packId + "/manifest?revision=1";
  const apiPath = uri => uri.replace(/^\/api\/v1/, "");
  async function download(path, expected) {
    const response = await request(path);
    assert.equal(response.status, 200);
    const data = Buffer.from(await response.arrayBuffer());
    const hash = checksum(data);
    assert.equal(response.headers.get("content-digest"), `sha-256=:${Buffer.from(hash, "hex").toString("base64")}:`);
    if (expected) {
      assert.equal(data.length, expected.bytes);
      assert.equal(hash, expected.sha256);
    }
    return data;
  }
  const initial = await download(manifestPath);
  assert.equal(checksum(initial), built.sha256);
  for (const entry of built.assets) await download(apiPath(entry.uri), entry);
  for (const [runtime, uri] of Object.entries(built.model_manifest.manifests_by_runtime)) {
    const model = modelManifestSchema.parse(JSON.parse((await download(apiPath(uri))).toString("utf8")));
    assert.equal(model.runtime, runtime);
    assert.equal(model.deployment_scope, "runtime_parity_only");
    const path = apiPath(uri).slice(0, apiPath(uri).lastIndexOf("/") + 1);
    for (const file of [model.artifact, model.label_map, model.golden]) await download(path + file.uri, file);
    assert.equal((await request(path + "unlisted.onnx")).status, 404);
  }

  await reviewer.sdk.publishSign(draft.id, 2);
  assert.deepEqual(await download(manifestPath), initial);
  const videoUri = apiPath(built.assets.find(entry => entry.uri.endsWith(video.id)).uri);
  await reviewer.sdk.revokeMedia(video.id, "Test rights withdrawn");
  assert.equal((await request(videoUri)).status, 404);
  assert.deepEqual((await sdk.packManifest(packId, 1)).assets.map(entry => entry.uri.split("/").at(-1)), [poster.id]);

  const latest = await buildPack(database, packId, modelVersion, lessons);
  assert.equal(latest.revision, 2);
  assert.equal(latest.assets.some(entry => entry.uri.endsWith(video.id)), false);
  const old = await database.packRevision.findUniqueOrThrow({ where: { pack_id_revision: { pack_id: packId, revision: 1 } } });
  assert.equal(old.sha256, built.sha256);
  assert.equal(old.manifest_snapshot.manifest.assets.length, 2);
  assert.equal((await sdk.packs()).items.find(item => item.pack_id === packId).bytes, latest.bytes);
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
