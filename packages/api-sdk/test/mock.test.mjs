import assert from "node:assert/strict";
import { test } from "node:test";
import { setupServer } from "msw/node";
import { ApiError, contracts, createClient } from "../dist/index.js";
import { createMockHandlers, MOCK_BASE_URL, PILOT_LESSON_ID, PILOT_PACK_ID, pilotSigns } from "../dist/mock.js";

test("SDK drives the Wave 1 lesson against MSW with account isolation and conflict handling", async () => {
  const server = setupServer(...createMockHandlers());
  server.listen({ onUnhandledRequest: "error" });
  try {
    const options = { baseUrl: MOCK_BASE_URL, token: () => "learner-A" };
    const client = createClient(options);
    const other = createClient({ ...options, token: () => "learner-B" });
    assert.equal((await client.signs()).items.length, 10);
    assert.equal((await client.signs({ q: "nuoc" })).items[0].gloss, "water");
    assert.equal((await client.packManifest(PILOT_PACK_ID)).model_manifest.fixture_only, true);
    await assert.rejects(createClient({ baseUrl: MOCK_BASE_URL }).me(), { status: 401 });
    const lesson = await client.lesson(PILOT_LESSON_ID);
    const sign_id = lesson.steps[0].sign_id;
    const input = {
      attempt_id: "c134a010-72b9-4134-88fd-67c81b713801", sign_id, lesson_id: lesson.lesson_id,
      lesson_revision: 1, skill: "expressive", outcome: "insufficient_signal",
      occurred_at: "2026-12-05T08:31:00Z", assisted: false,
    };
    assert.equal((await client.attempt(input)).outcome, "insufficient_signal");
    assert.deepEqual(await client.attempt(input), { attempt_id: input.attempt_id, outcome: input.outcome });
    await assert.rejects(client.attempt({ ...input, outcome: "matched" }), { status: 409 });
    assert.deepEqual((await client.reviews()).items, []);
    await client.saveSign(sign_id);
    assert.equal((await client.savedSigns()).items.length, 1);
    assert.equal((await other.savedSigns()).items.length, 0);
    await client.saveLesson(lesson.lesson_id);
    assert.equal((await client.savedLessons()).items.length, 1);
    assert.equal((await other.savedLessons()).items.length, 0);
    await client.unsaveLesson(lesson.lesson_id);
    assert.equal((await client.savedLessons()).items.length, 0);
    const analytics = await client.analytics();
    assert.equal(analytics.total_attempts, 1);
    const board = await client.leaderboard();
    assert.ok(board.entries.length >= 1);
    assert.equal(board.my_total_xp, analytics.total_xp);
    const savedProfile = await client.saveLearningProfile({
      daily_goal_xp: 50,
      level: "intermediate",
      preferred_topics: ["food"],
      placement_score: 4,
    });
    assert.equal(savedProfile.level, "intermediate");
    const rec = await client.recommendations();
    assert.equal(rec.recommended_daily_xp, 50);
    assert.ok(rec.recommendations.length >= 1);
    const chat = await client.assistantChat({ message: "ký hiệu water nghĩa là gì?", locale: "vi" });
    assert.equal(chat.provider, "fallback");
    assert.ok(chat.referenced_signs.some(s => s.gloss === "water"));
    const progress = { locked_revision: 1, current_position: 1, status: "in_progress" };
    await client.saveProgress(lesson.lesson_id, progress);
    assert.equal((await client.saveProgress(lesson.lesson_id, { ...progress, current_position: 0 })).current_position, 1);
    await assert.rejects(client.saveProgress(lesson.lesson_id, { ...progress, locked_revision: 2 }), { status: 409 });
    const conflictPayload = contracts.errorEnvelope.parse({
      error: { code: "REVISION_CONFLICT", message: "Locked", request_id: "r1", state: { ...progress, lesson_id: lesson.lesson_id, updated_at: "2026-12-05T00:00:00.000Z" } },
    });
    const apiErr = new ApiError(409, conflictPayload.error.code, conflictPayload.error.message, "r1", {
      state: conflictPayload.error.state,
      termsVersion: "v2",
    });
    assert.equal(apiErr.state?.locked_revision, 1);
    assert.equal(apiErr.termsVersion, "v2");
    assert.ok(contracts.signDetail.parse({ ...pilotSigns[0], synonyms: ["trái táo"], confusable_sign_ids: [pilotSigns[1].id] }));
    assert.ok(contracts.draftInput.parse({ gloss: "water", meaning_vi: "nước", topic: "food", instructions_vi: "Chạm cằm" }));
    assert.ok(contracts.mediaInput.parse({
      kind: "video", variant_label: "default", is_primary: true, object_key: "signs/water.mp4",
      source: "Studio", rights_scope: "public", sha256: "a".repeat(64), bytes: 1024, expected_revision: 1,
    }));
    assert.ok(contracts.staffSignItem.parse({
      id: pilotSigns[0].id, gloss: "apple", meaning_vi: "táo", topic: "food", status: "draft", revision: 1,
      last_edited_by: "11111111-1111-4111-8111-111111111111", media: [],
    }));
    const validLandmarks = [
      [[0.1, 0.2, 0.0], [0.2, 0.3, 0.0]],
      [[0.15, 0.25, 0.0], [0.25, 0.35, 0.0]],
    ];
    await assert.rejects(
      client.reverseSearch({ model_version: "stgcn-v1", schema_version: "holistic-543", landmarks: validLandmarks }),
      { status: 403, code: "CONSENT_REQUIRED" },
    );
    await client.setConsent("reverse_landmarks", { scope_key: "account", granted: true, terms_version: "v1" });
    const insuff = await client.reverseSearch({ model_version: "stgcn-v1", schema_version: "holistic-543", landmarks: [validLandmarks[0]] });
    assert.equal(insuff.status, "insufficient_signal");
    assert.deepEqual(insuff.candidates, []);
    const matched = await client.reverseSearch({ model_version: "stgcn-v1", schema_version: "holistic-543", landmarks: validLandmarks });
    assert.equal(matched.status, "matched");
    assert.equal(matched.candidates.length, 5);
    const chosen = matched.candidates[0].sign_id;
    assert.deepEqual(await client.feedback(matched.request_id, chosen), { selected_sign_id: chosen });
    assert.deepEqual(await client.feedback(matched.request_id, chosen), { selected_sign_id: chosen });
    await assert.rejects(client.feedback(matched.request_id, null), { status: 409, code: "FEEDBACK_CONFLICT" });
    await assert.rejects(other.feedback(matched.request_id, chosen), { status: 404 });
    const composed = await client.studioCompose({ tokens: ["NOT", "WATER"], locale: "vi", preserve_negation: true });
    assert.equal(composed.status, "ok");
    assert.ok(composed.sentence?.includes("không"));
    const rendered = await client.renderStudioVideo({ text: "drink water", locale: "en" });
    assert.equal(rendered.segments.length, 2);
    assert.equal(rendered.duration_ms, 2400);
    const spelled = await client.fingerspelling({
      model_version: contracts.SPELLING_MODEL_VERSION,
      schema_version: contracts.REVERSE_SEARCH_SCHEMA_VERSION,
      landmarks: validLandmarks,
    });
    assert.equal(spelled.status, "matched");
    assert.equal(spelled.text, "ANNA");
    const room = await client.createRoom();
    assert.equal(room.status, "waiting");
    const joined = await other.joinRoom(room.room_id, { invite_code: room.invite_code });
    assert.equal(joined.role, "guest");
    assert.equal(joined.participants.length, 2);
    const ice = await other.roomIceServers(room.room_id);
    assert.equal(ice.ttl_seconds, 300);
    const ended = await client.endRoom(room.room_id);
    assert.equal(ended.status, "ended");
  } finally {
    server.close();
  }
});
