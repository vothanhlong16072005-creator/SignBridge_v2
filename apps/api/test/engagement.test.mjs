import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { contracts } from "@signbridge/api-sdk";
import { PILOT_LESSON_ID, pilotSigns } from "@signbridge/api-sdk/mock";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

test("saved lessons, real XP analytics streak, and real leaderboard isolate accounts and leak no PII", { skip: integrationSkip }, async t => {
  const { database, account } = await integrationApp(t);
  const [alice, bob] = await Promise.all([account("learner"), account("learner")]);
  const signId = pilotSigns[0].id;
  const now = new Date();
  const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1, 10, 0, 0));
  const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 9, 30, 0));

  try {
    // 1. Saved lessons CRUD + account isolation + 404 unknown lesson
    assert.deepEqual((await alice.sdk.savedLessons()).items, []);
    await assert.rejects(alice.sdk.saveLesson(randomUUID()), { status: 404 });
    await alice.sdk.saveLesson(PILOT_LESSON_ID);
    const aliceSaved = await alice.sdk.savedLessons();
    assert.equal(aliceSaved.items.length, 1);
    assert.equal(aliceSaved.items[0].lesson_id, PILOT_LESSON_ID);
    assert.deepEqual((await bob.sdk.savedLessons()).items, []);

    await alice.sdk.unsaveLesson(PILOT_LESSON_ID);
    assert.deepEqual((await alice.sdk.savedLessons()).items, []);

    // 2. Empty analytics defaults
    const emptyAnalytics = contracts.learnerAnalytics.parse(await alice.sdk.analytics());
    assert.equal(emptyAnalytics.current_streak_days, 0);
    assert.equal(emptyAnalytics.total_attempts, 0);
    assert.equal(emptyAnalytics.accuracy_percent, 0);

    // 3. Attempts across two consecutive UTC days (yesterday + today) -> streak = 2, real XP
    await alice.sdk.attempt({
      attempt_id: randomUUID(),
      sign_id: signId,
      lesson_id: PILOT_LESSON_ID,
      lesson_revision: 1,
      skill: "receptive",
      outcome: "matched",
      occurred_at: yesterday.toISOString(),
      assisted: false,
    });
    await alice.sdk.attempt({
      attempt_id: randomUUID(),
      sign_id: signId,
      lesson_id: PILOT_LESSON_ID,
      lesson_revision: 1,
      skill: "receptive",
      outcome: "matched",
      occurred_at: today.toISOString(),
      assisted: false,
    });
    await alice.sdk.attempt({
      attempt_id: randomUUID(),
      sign_id: signId,
      lesson_id: PILOT_LESSON_ID,
      lesson_revision: 1,
      skill: "receptive",
      outcome: "incorrect",
      occurred_at: today.toISOString(),
      assisted: false,
    });

    const aliceAnalytics = contracts.learnerAnalytics.parse(await alice.sdk.analytics());
    assert.equal(aliceAnalytics.current_streak_days, 2);
    assert.equal(aliceAnalytics.longest_streak_days, 2);
    assert.equal(aliceAnalytics.total_attempts, 3);
    assert.equal(aliceAnalytics.matched_attempts, 2);
    assert.ok(aliceAnalytics.total_xp >= 20);
    assert.equal(aliceAnalytics.daily_xp.length, 2);
    assert.equal(aliceAnalytics.accuracy_percent, 66.7);
    assert.ok(aliceAnalytics.topic_mastery.some(entry => entry.attempts === 3));

    // Bob has 1 matched attempt -> lower XP than Alice
    await bob.sdk.attempt({
      attempt_id: randomUUID(),
      sign_id: signId,
      lesson_id: PILOT_LESSON_ID,
      lesson_revision: 1,
      skill: "receptive",
      outcome: "matched",
      occurred_at: today.toISOString(),
      assisted: false,
    });

    const boardRes = await alice.request("/leaderboard");
    assert.equal(boardRes.status, 200);
    const rawBoard = await boardRes.text();
    assert.equal(rawBoard.includes("auth_subject"), false);
    const board = contracts.leaderboardResult.parse(JSON.parse(rawBoard));
    const aliceEntry = board.entries.find(e => e.user_id === alice.id);
    const bobEntry = board.entries.find(e => e.user_id === bob.id);
    assert.ok(aliceEntry && aliceEntry.is_me);
    assert.ok(bobEntry && !bobEntry.is_me);
    assert.ok(aliceEntry.rank < bobEntry.rank);
    assert.equal(board.my_rank, aliceEntry.rank);
    assert.equal(board.my_total_xp, aliceAnalytics.total_xp);
  } finally {
    await database.xpEvent.deleteMany({ where: { user_id: { in: [alice.id, bob.id] } } });
    await database.reviewState.deleteMany({ where: { user_id: { in: [alice.id, bob.id] } } });
    await database.attempt.deleteMany({ where: { user_id: { in: [alice.id, bob.id] } } });
    await database.userSavedLesson.deleteMany({ where: { user_id: { in: [alice.id, bob.id] } } });
    await database.user.deleteMany({ where: { id: { in: [alice.id, bob.id] } } });
  }
});

