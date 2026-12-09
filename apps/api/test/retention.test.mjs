import assert from "node:assert/strict";
import test from "node:test";
import { purgeExpired } from "../dist/src/maintenance/purge.js";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

test("retention removes expired feedback by cascade and keeps consent evidence until purge_at",
  { skip: integrationSkip }, async t => {
    const { database, account } = await integrationApp(t);
    const { id: user_id } = await account();
    const now = new Date();
    const day = 86400000;
    async function request(offset) {
      return database.reverseRequest.create({ data: { user_id, candidate_sign_ids: [], model_version: "wave0-pilot",
        expires_at: new Date(+now + offset), feedback: { create: { selected_sign_id: null } } } });
    }
    async function consent(offset, revoked) {
      const end = new Date(+now + offset - 90 * day);
      return database.userConsent.create({ data: { user_id, purpose: "reverse_landmarks", scope_key: "account",
        terms_version: "v1", granted_at: new Date(+end - 365 * day), revoked_at: revoked ? end : null,
        expires_at: end, purge_at: new Date(+now + offset) } });
    }
    const expired = await request(0), live = await request(day);
    const revoked = await consent(-day, true), expiredConsent = await consent(0, false), held = await consent(day, true);
    await purgeExpired(database, now);
    await purgeExpired(database, now);
    assert.equal(await database.reverseRequest.count({ where: { id: expired.id } }), 0);
    assert.equal(await database.reverseFeedback.count({ where: { request_id: expired.id } }), 0);
    assert.equal(await database.reverseRequest.count({ where: { id: live.id } }), 1);
    assert.equal(await database.reverseFeedback.count({ where: { request_id: live.id } }), 1);
    assert.equal(await database.userConsent.count({ where: { id: { in: [revoked.id, expiredConsent.id] } } }), 0);
    assert.equal(await database.userConsent.count({ where: { id: held.id } }), 1);
  });
