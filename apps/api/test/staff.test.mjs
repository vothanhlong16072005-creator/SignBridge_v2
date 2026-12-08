import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

const text = { gloss: "CMS", meaning_vi: "CMS fixture", topic: "staff-test" };
const poster = {
  kind: "poster", variant_label: "main", is_primary: true,
  object_key: "https://media.example.test/staff/poster.webp", source: "Integration fixture",
  rights_scope: "integration", bytes: 8, sha256: createHash("sha256").update("cms-test").digest("hex"),
};
const send = (account, method, path, body, headers) => account.request("/staff" + path, { method, body, headers });

async function expect(pendingResponse, status, code) {
  const response = await pendingResponse;
  const body = await response.json();
  assert.equal(response.status, status, body.error?.code);
  if (code) assert.equal(body.error?.code, code);
  return body;
}

async function staffApp(t) {
  const app = await integrationApp(t);
  const { database, onCleanup } = app;
  const users = [];
  onCleanup(async () => {
    const edited = await database.sign.findMany({
      where: { last_edited_by: { in: users } }, select: { id: true },
    });
    const ids = edited.map(({ id }) => id);
    const where = { sign_id: { in: ids } };
    await database.sign.updateMany({ where: { id: { in: ids } }, data: { published_revision: null } });
    await database.signAlias.deleteMany({ where });
    await database.signRevisionMedia.deleteMany({ where });
    await database.mediaAsset.deleteMany({ where });
    await database.signRevision.deleteMany({ where });
    await database.sign.deleteMany({ where: { id: { in: ids } } });
    await database.user.deleteMany({ where: { id: { in: users } } });
  });
  return { ...app, account: async role => {
    const account = await app.account(role);
    users.push(account.id);
    return account;
  } };
}

test("staff permissions come from the database and an admin needs another reviewer", { skip: integrationSkip }, async t => {
  const { account, database, request } = await staffApp(t);
  const learner = await account();
  const editor = await account("editor");
  const reviewer = await account("reviewer");
  const admin = await account("admin");

  await expect(send({ request }, "POST", "/signs", text), 401);
  await expect(send(learner, "POST", "/signs", { ...text, role: "admin" }, { "x-role": "admin" }), 403);
  await expect(send(reviewer, "POST", "/signs", text), 403);

  const created = await expect(send(editor, "POST", "/signs", { ...text, last_edited_by: reviewer.id }), 201);
  const path = "/signs/" + created.id;
  assert.equal(created.status, "draft");
  assert.equal((await database.sign.findUniqueOrThrow({ where: { id: created.id } })).last_edited_by, editor.id);
  await expect(request(path), 404);
  await expect(send(learner, "GET", "/signs"), 403);
  await expect(send(learner, "GET", path), 403);
  const draftList = await expect(send(reviewer, "GET", "/signs?status=draft&limit=50"), 200);
  assert.ok(draftList.items.some(item => item.id === created.id && item.last_edited_by === editor.id));
  const draftDetail = await expect(send(editor, "GET", path), 200);
  assert.equal(draftDetail.revision, 1);
  assert.equal(draftDetail.last_edited_by, editor.id);
  await expect(send(reviewer, "PATCH", path, { expected_revision: 1, gloss: "DENIED" }), 403);
  await expect(send(reviewer, "POST", path + "/media", poster), 403);
  const media = await expect(send(editor, "POST", path + "/media", poster), 201);
  await expect(send(reviewer, "PATCH", "/media/" + media.id, { expected_revision: 2, source: "Denied" }), 403);
  await expect(send(editor, "POST", "/media/" + media.id + "/revoke", { reason: "Denied" }), 403);
  await expect(send(editor, "POST", path + "/publish", { expected_revision: 2 }), 403);
  await expect(send(learner, "POST", path + "/publish", { expected_revision: 2 }), 403);
  await expect(send(reviewer, "POST", path + "/publish", { expected_revision: 2 }), 200);
  const approved = await database.signRevision.findUniqueOrThrow({
    where: { sign_id_revision: { sign_id: created.id, revision: 2 } },
  });
  assert.equal(approved.reviewer, reviewer.id);
  assert.ok(approved.reviewed_at instanceof Date);

  await expect(send(admin, "PATCH", path, { expected_revision: 2, gloss: "CMS ADMIN" }), 200);
  await expect(send(admin, "POST", path + "/publish", { expected_revision: 3 }), 403);
  await expect(send(reviewer, "POST", path + "/publish", { expected_revision: 3 }), 200);
  await database.user.update({ where: { id: editor.id }, data: { role: "learner" } });
  await expect(send(editor, "PATCH", path, { expected_revision: 3, meaning_vi: "Denied" }), 403);
});

test("concurrent drafts preserve the public revision and media constraints are atomic", { skip: integrationSkip }, async t => {
  const { account, database, request, sdk } = await staffApp(t);
  const editor = await account("editor");
  const admin = await account("admin");
  const created = await expect(send(editor, "POST", "/signs", text), 201);
  const path = "/signs/" + created.id;
  const media = await expect(send(editor, "POST", path + "/media", poster), 201);
  await expect(send(editor, "POST", path + "/media", { ...poster, variant_label: "other" }), 409, "PRIMARY_MEDIA_CONFLICT");
  assert.equal(await database.mediaAsset.count({ where: { sign_id: created.id } }), 1);
  const video = { ...poster, kind: "video", object_key: "cms-test/main.webm" };
  await expect(send(editor, "POST", path + "/media", video), 201);
  await expect(send(editor, "POST", path + "/media", video), 409, "PRIMARY_MEDIA_CONFLICT");
  await expect(send(editor, "POST", path + "/media", { ...video, variant_label: "other" }), 201);
  await expect(send(admin, "POST", path + "/publish", { expected_revision: 3 }), 409, "REVISION_CONFLICT");
  await expect(send(admin, "POST", path + "/publish", { expected_revision: 4 }), 200);
  await database.signAlias.create({
    data: { sign_id: created.id, locale: "vi", normalized_alias: "tu dong nghia cms" },
  });
  const before = await expect(request(path), 200);
  assert.equal(before.poster_url, poster.object_key);
  assert.deepEqual(before.synonyms, ["tu dong nghia cms"]);
  const list = await sdk.signs({ q: "tu dong nghia cms", topic: text.topic });
  assert.deepEqual(list.items.find(item => item.id === created.id)?.synonyms, before.synonyms);

  const edits = await Promise.all(["FIRST", "SECOND"].map(gloss => send(editor, "PATCH", path, { expected_revision: 4, gloss })));
  assert.deepEqual(edits.map(edit => edit.status).sort(), [200, 409]);
  await expect(edits.find(edit => edit.status === 409), 409, "REVISION_CONFLICT");
  await expect(send(editor, "PATCH", "/media/" + media.id, { expected_revision: 4, source: "Stale" }), 409, "REVISION_CONFLICT");
  const updated = await expect(send(admin, "PATCH", "/media/" + media.id, { expected_revision: 5, source: "Amended" }), 200);
  assert.notEqual(updated.id, media.id);
  assert.equal(updated.revision, 6);
  assert.deepEqual(await expect(request(path), 200), before);
  await expect(send(admin, "POST", path + "/publish", { expected_revision: 6 }), 403);
  const reviewer = await account("reviewer");
  await expect(send(reviewer, "POST", path + "/publish", { expected_revision: 6 }), 200);
  const published = await expect(request(path), 200);
  assert.equal(published.content_revision, 6);
  assert.equal(published.media.find(asset => asset.id === updated.id)?.source, "Amended");
  assert.equal((await database.mediaAsset.findUniqueOrThrow({ where: { id: media.id } })).source, poster.source);
});

test("media revocation removes existing and copied assets from every public surface", { skip: integrationSkip }, async t => {
  const { account, database, sdk, onCleanup } = await staffApp(t);
  const editor = await account("editor");
  const reviewer = await account("reviewer");
  const sign = await expect(send(editor, "POST", "/signs", { ...text, gloss: "CMS REVOKE" }), 201);
  const path = "/signs/" + sign.id;
  const asset = await expect(send(editor, "POST", path + "/media", poster), 201);
  await expect(send(reviewer, "POST", path + "/publish", { expected_revision: 2 }), 200);
  const copy = await expect(send(editor, "PATCH", "/media/" + asset.id, { expected_revision: 2, source: "Updated attribution" }), 200);
  await expect(send(reviewer, "POST", path + "/publish", { expected_revision: 3 }), 200);

  const pack = await database.pack.create({ data: {} });
  onCleanup(async () => {
    await database.packRevision.deleteMany({ where: { pack_id: pack.id } });
    await database.pack.delete({ where: { id: pack.id } });
  });
  const lesson = await database.lesson.create({ data: {} });
  onCleanup(async () => {
    await database.packLesson.deleteMany({ where: { lesson_id: lesson.id } });
    await database.lessonStep.deleteMany({ where: { lesson_id: lesson.id } });
    await database.lessonRevision.deleteMany({ where: { lesson_id: lesson.id } });
    await database.lesson.delete({ where: { id: lesson.id } });
  });
  const now = new Date();
  const model = "wave0-pilot";
  for (const revision of [1, 2]) {
    await database.packRevision.create({ data: {
      pack_id: pack.id, revision, bytes: 0, manifest_key: "staff-fixture", sha256: "0".repeat(64),
      published_at: now, model_version: model,
    } });
    await database.lessonRevision.create({ data: {
      lesson_id: lesson.id, revision, title: "Staff integration", published_at: now, minimum_model_version: model,
      steps: { create: { position: 0, kind: "watch", sign_id: sign.id } },
      pack: { create: { pack_id: pack.id, pack_revision: revision } },
    } });
    assert.equal((await sdk.lesson(lesson.id, revision)).steps[0].media[0].id, copy.id);
    assert.equal((await sdk.packManifest(pack.id, revision)).assets[0].uri, poster.object_key);
  }
  const revocation = await expect(send(reviewer, "POST", "/media/" + asset.id + "/revoke", { reason: "Rights expired" }), 200);
  assert.ok(revocation.revoked_at);
  const retry = await expect(send(reviewer, "POST", "/media/" + asset.id + "/revoke", { reason: "Retry" }), 200);
  assert.equal(retry.revoked_at, revocation.revoked_at);
  assert.equal(retry.revoke_reason, "Rights expired");
  assert.equal(await database.mediaAsset.count({ where: { sign_id: sign.id, revoked_at: { not: null } } }), 2);
  await expect(send(editor, "POST", path + "/media", poster), 409, "MEDIA_REVOKED");
  assert.deepEqual((await sdk.sign(sign.id)).media, []);
  assert.equal((await sdk.signs({ q: "CMS REVOKE" })).items.find(item => item.id === sign.id)?.poster_url, null);
  for (const revision of [1, 2]) {
    assert.deepEqual((await sdk.lesson(lesson.id, revision)).steps[0].media, []);
    assert.deepEqual((await sdk.packManifest(pack.id, revision)).assets, []);
  }
});
