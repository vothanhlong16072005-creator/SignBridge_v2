import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { contracts } from "@signbridge/api-sdk";
import { PILOT_LESSON_ID, pilotSigns } from "@signbridge/api-sdk/mock";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

test("dictionary paging and Vietnamese search use public revisions and aliases", { skip: integrationSkip }, async t => {
  const { database, account, sdk, request } = await integrationApp(t);
  const editor = await account("editor");
  const draft = await database.sign.create({ data: {
    gloss: "Draft", meaning_vi: "bí mật", topic: "food", normalized_search: "bi mat", last_edited_by: editor.id,
  } });
  const alias = { sign_id: pilotSigns[0].id, locale: "vi", normalized_alias: "trai bom " + randomUUID() };
  await database.signAlias.create({ data: alias });
  try {
    const found = [];
    let cursor;
    do {
      const page = await sdk.signs({ cursor, limit: 3 });
      found.push(...page.items.map(sign => sign.id));
      cursor = page.next_cursor ?? undefined;
    } while (cursor);
    assert.deepEqual(found, pilotSigns.map(sign => sign.id));
    for (const q of ["táo", "tao", "TRÁI BOM"]) {
      assert.deepEqual((await sdk.signs({ q, topic: "food" })).items.map(sign => sign.id), [pilotSigns[0].id]);
    }
    assert.deepEqual((await sdk.signs({ q: "bí mật" })).items, []);
    assert.equal((await request("/signs/" + draft.id)).status, 404);
    assert.equal((await request("/signs?limit=51")).status, 400);
    assert.equal((await request("/signs?cursor=invalid")).status, 400);
    assert.equal((await sdk.sign(pilotSigns[0].id)).content_revision, 1);
    assert.equal((await sdk.lessons()).items[0].lesson_id, PILOT_LESSON_ID);
    assert.deepEqual((await sdk.lesson(PILOT_LESSON_ID, 1)).steps.map(step => step.position), [0, 1, 2]);
    assert.equal((await request("/lessons/" + PILOT_LESSON_ID + "?revision=2")).status, 404);
  } finally {
    await database.signAlias.delete({ where: { sign_id_locale_normalized_alias: alias } });
    await database.sign.delete({ where: { id: draft.id } });
    await database.user.delete({ where: { id: editor.id } });
  }
});

test("learner state is isolated and progress merges under concurrent retries", { skip: integrationSkip }, async t => {
  const { database, account, request } = await integrationApp(t);
  const [a, b, unknown] = await Promise.all([account(), account(), account("learner", false)]);
  const id = pilotSigns[0].id;
  const lesson = "/me/progress/" + PILOT_LESSON_ID;
  const saved = "/me/saved-signs/" + id;
  const installation = randomUUID();
  const setConsent = body => a.request("/me/consents/camera", { method: "PUT", body: { scope_key: installation, ...body } });
  const users = [a.id, b.id];
  try {
    const unauthorized = await request("/me", { token: "private-invalid-token" });
    assert.equal(unauthorized.status, 401);
    const raw = await unauthorized.text();
    assert.equal(raw.includes("private-invalid-token"), false);
    assert.equal(contracts.errorEnvelope.parse(JSON.parse(raw)).error.code, "UNAUTHENTICATED");
    assert.equal((await unknown.request("/me")).status, 403);
    assert.equal((await a.sdk.me()).id, a.id);
    assert.deepEqual((await a.sdk.me()).permissions, []);
    await database.user.update({ where: { id: a.id }, data: { role: "editor" } });
    assert.deepEqual((await a.sdk.me()).permissions, ["edit"]);
    assert.equal((await a.request("/me/progress?user_id=" + b.id)).status, 400);
    assert.equal((await a.request(lesson, {
      method: "PUT", body: { user_id: b.id, locked_revision: 1, current_position: 0, status: "in_progress" },
    })).status, 400);

    const results = await Promise.all([1, 3].map(current_position => a.request(lesson, {
      method: "PUT", body: { locked_revision: 1, current_position, status: current_position === 3 ? "completed" : "in_progress" },
    })));
    assert.deepEqual(results.map(result => result.status).sort(), [200, 201]);
    const completed = (await a.sdk.progress()).items[0];
    assert.equal(completed.current_position, 3);
    assert.equal(completed.status, "completed");
    assert.deepEqual((await a.sdk.progress({ status: "in_progress" })).items, []);
    assert.deepEqual(await a.sdk.saveProgress(PILOT_LESSON_ID, { locked_revision: 1, current_position: 0, status: "in_progress" }), completed);
    assert.deepEqual((await b.sdk.progress()).items, []);
    const phone = a.device();
    const conflict = await phone.request(lesson, {
      method: "PUT", body: { locked_revision: 2, current_position: 0, status: "in_progress" },
    });
    assert.equal(conflict.status, 409);
    const revisionError = contracts.errorEnvelope.parse(await conflict.json()).error;
    assert.equal(revisionError.code, "REVISION_CONFLICT");
    assert.deepEqual(revisionError.state, completed);

    await a.sdk.saveSign(id);
    await a.sdk.saveSign(id);
    assert.deepEqual((await a.sdk.savedSigns()).items.map(sign => sign.id), [id]);
    assert.deepEqual((await b.sdk.savedSigns()).items, []);
    await b.sdk.unsaveSign(id);
    assert.equal((await a.sdk.savedSigns()).items.length, 1);
    await a.sdk.unsaveSign(id);
    await a.sdk.unsaveSign(id);
    assert.deepEqual((await a.sdk.savedSigns()).items, []);
    assert.equal((await request("/me/saved-signs/" + id, { method: "PUT" })).status, 401);
    assert.equal((await a.request(saved + "?user_id=" + b.id, { method: "DELETE" })).status, 204);

    const currentTerms = (await a.sdk.consents(installation)).find(consent => consent.purpose === "camera").terms_version;
    const stale = await phone.request("/me/consents/camera", {
      method: "PUT", body: { scope_key: installation, granted: true, terms_version: "old-terms" },
    });
    assert.equal(stale.status, 409);
    const termsError = contracts.errorEnvelope.parse(await stale.json()).error;
    assert.equal(termsError.code, "TERMS_CHANGED");
    assert.equal(termsError.terms_version, currentTerms);
    const grant = await a.sdk.setConsent("camera", { granted: true, scope_key: installation, terms_version: currentTerms });
    const retry = await a.sdk.setConsent("camera", { granted: true, scope_key: installation, terms_version: currentTerms });
    assert.deepEqual(retry, grant);
    assert.equal(grant.granted, true);
    assert.ok(grant.expires_at > grant.granted_at);
    assert.ok((await b.sdk.consents(installation)).every(consent => !consent.granted));
    const revoked = await setConsent({ granted: false, terms_version: "old-terms" });
    assert.equal(revoked.status, 200);
    const revokedConsent = contracts.consent.parse(await revoked.json());
    assert.ok(revokedConsent.revoked_at);
    assert.equal(revokedConsent.granted, false);
    assert.equal((await a.sdk.consents(installation)).find(c => c.purpose === "camera").granted, false);

    await database.reviewState.createMany({ data: ["expressive", "receptive"].map(skill => ({
      user_id: a.id, sign_id: id, skill, ease: 2.5, interval_days: 1, repetitions: 1, due_at: new Date(0),
    })) });
    const reviews = await a.sdk.reviews({ limit: 1 });
    assert.equal(reviews.items[0].skill, "receptive");
    assert.equal((await a.sdk.reviews({ cursor: reviews.next_cursor })).items[0].skill, "expressive");
    assert.deepEqual((await b.sdk.reviews()).items, []);
  } finally {
    const where = { user_id: { in: users } };
    await database.reviewState.deleteMany({ where });
    await database.userConsent.deleteMany({ where });
    await database.userSavedSign.deleteMany({ where });
    await database.userLessonProgress.deleteMany({ where });
    await database.user.deleteMany({ where: { id: { in: users } } });
  }
});
