import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { contracts } from "@signbridge/api-sdk";
import { PILOT_LESSON_ID, pilotSigns } from "@signbridge/api-sdk/mock";
import { replayAttempts } from "@signbridge/shared-domain";
import { replayReview } from "../dist/src/attempts/replay-review.js";
import { Database } from "../dist/src/auth/database.js";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

const defaultAttempt = change => ({
  attempt_id: randomUUID(), sign_id: pilotSigns[0].id,
  lesson_id: null, lesson_revision: null, skill: "expressive", outcome: "matched",
  occurred_at: "2025-01-03T08:30:00.000Z", assisted: false, ...change,
});
const post = (account, body) => account.request("/me/attempts", { method: "POST", body });

async function clean(database, ...accounts) {
  const ids = accounts.map(account => account.id);
  const where = { user_id: { in: ids } };
  await database.xpEvent.deleteMany({ where });
  await database.reviewState.deleteMany({ where });
  await database.attempt.deleteMany({ where });
  await database.user.deleteMany({ where: { id: { in: ids } } });
}

test("attempt ingestion serializes retries and isolates idempotency by account", { skip: integrationSkip }, async t => {
  const { database, account, request } = await integrationApp(t);
  const [a, b] = await Promise.all([account(), account()]);
  const attempt = defaultAttempt({ lesson_id: PILOT_LESSON_ID, lesson_revision: 1 });
  const where = { user_id: a.id };
  try {
    assert.equal((await request("/me/attempts", { method: "POST", body: attempt })).status, 401);
    const results = await Promise.all([post(a, attempt), post(a, attempt)]);
    assert.deepEqual(results.map(result => result.status).sort(), [200, 201]);
    for (const result of results) {
      assert.deepEqual(contracts.attemptReceipt.parse(await result.json()), { attempt_id: attempt.attempt_id, outcome: "matched" });
    }
    const retry = { ...attempt, occurred_at: "2025-01-03T15:30:00+07:00", model_version: null };
    assert.equal((await post(a, retry)).status, 200);
    assert.equal((await post(a, { ...attempt, assisted: true })).status, 409);
    assert.equal((await post(b, { ...attempt, assisted: true })).status, 201);
    assert.equal(await database.attempt.count({ where }), 1);
    const xp = await database.xpEvent.findMany({ where });
    assert.deepEqual(xp.map(event => event.delta), [10]);
    assert.equal((await database.reviewState.findFirstOrThrow({ where })).repetitions, 1);

    const conflicting = defaultAttempt({ skill: "receptive" });
    const race = await Promise.all([post(a, conflicting), post(a, { ...conflicting, outcome: "incorrect" })]);
    assert.deepEqual(race.map(result => result.status).sort(), [201, 409]);

    for (const body of [
      defaultAttempt({ lesson_id: PILOT_LESSON_ID }),
      defaultAttempt({ lesson_id: PILOT_LESSON_ID, lesson_revision: undefined }),
      defaultAttempt({ lesson_id: PILOT_LESSON_ID, lesson_revision: 1, sign_id: pilotSigns[9].id }),
      defaultAttempt({ model_version: "unregistered-model" }),
    ]) {
      assert.equal((await post(a, body)).status, 422);
    }
    assert.equal(await database.attempt.count({ where }), 2);
  } finally {
    await clean(database, a, b);
  }
});

test("attempt ingestion replays late events by time and ID and rolls back all effects", { skip: integrationSkip }, async t => {
  const { database, account } = await integrationApp(t);
  const [a, b] = await Promise.all([account(), account()]);
  const late = defaultAttempt({
    attempt_id: "30000000-0000-4000-8000-000000000001", outcome: "incorrect", model_version: "wave0-pilot",
  });
  const laterTie = defaultAttempt({ attempt_id: "30000000-0000-4000-8000-000000000002" });
  const nextDay = defaultAttempt({ occurred_at: "2025-01-04T08:30:00.000Z", assisted: true });
  try {
    for (const event of [nextDay, laterTie, late]) assert.equal((await post(a, event)).status, 201);
    for (const event of [late, laterTie, nextDay]) assert.equal((await post(b, event)).status, 201);
    const history = [late, laterTie, nextDay];
    const expected = replayAttempts(history);
    const state = async ({ id }) => {
      const { user_id, due_at, ...row } = await database.reviewState.findFirstOrThrow({ where: { user_id: id } });
      return { ...row, due_at: due_at.toISOString() };
    };
    assert.deepEqual(await state(a), expected.reviews[0]);
    assert.deepEqual(await state(b), expected.reviews[0]);
    for (const outcome of ["skipped", "insufficient_signal"]) {
      assert.equal((await post(a, defaultAttempt({ outcome }))).status, 201);
    }
    assert.deepEqual(await state(a), expected.reviews[0]);
    const where = { user_id: a.id };
    assert.equal(await database.attempt.count({ where }), 5);
    assert.equal((await database.xpEvent.aggregate({ where, _sum: { delta: true } }))._sum.delta, expected.xp);
    assert.equal(await database.xpEvent.count({ where }), 3);

    const attempt = defaultAttempt({ occurred_at: "2099-01-01T00:00:00.000Z" });
    const original = Database.prototype.withUserLock;
    const fault = t.mock.method(Database.prototype, "withUserLock", function (id, operation) {
      return original.call(this, id, async tx => {
        await operation(tx);
        throw new Error("Integration test rollback");
      });
    });
    const failed = await post(a, attempt);
    fault.mock.restore();
    assert.equal(failed.status, 500);
    assert.equal(await database.attempt.count({ where }), 5);
    assert.equal(await database.xpEvent.count({ where }), 3);
    assert.deepEqual(await state(a), expected.reviews[0]);
    assert.equal((await post(a, attempt)).status, 201);
    assert.equal((await post(a, attempt)).status, 200);
    const stored = await database.attempt.findFirstOrThrow({ where: { ...where, attempt_id: attempt.attempt_id } });
    assert.equal(stored.occurred_at.toISOString(), stored.received_at.toISOString());
  } finally {
    await clean(database, a, b);
  }
});

test("long successful histories stay representable and a later failure resets the interval", () => {
  const history = Array.from({ length: 30 }, () => defaultAttempt());
  const review = replayReview(history);
  assert.equal(review.repetitions, 30);
  assert.equal(review.interval_days, 36_500);
  assert.ok(Number.isFinite(Date.parse(review.due_at)));
  const failure = defaultAttempt({ occurred_at: "2025-01-05T00:00:00.000Z", outcome: "incorrect" });
  const reset = replayReview([...history, failure]);
  assert.equal(reset.repetitions, 0);
  assert.equal(reset.interval_days, 1);
});
