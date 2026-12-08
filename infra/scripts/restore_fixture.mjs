import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createApp } from "../../apps/api/dist/src/app.js";
import { Database } from "../../apps/api/dist/src/auth/database.js";
import { FirebaseTokenVerifier } from "../../apps/api/dist/src/auth/firebase-token-verifier.js";

const mode = process.argv[2];
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.hostname, "127.0.0.1");
assert.equal(url.pathname, mode === "populate" ? "/drill_source" : "/drill_restored");
assert.ok(["populate", "replay"].includes(mode));
const app = await createApp();
try {
  const database = app.get(Database);
  const token = randomUUID();
  // Exercise server-side identity lookup and real routes with a local test identity.
  app.get(FirebaseTokenVerifier).verify = async supplied => {
    assert.ok(supplied === token);
    return "signbridge-pilot-learner-a";
  };
  await app.listen(0, "127.0.0.1");
  const base = (await app.getUrl()) + "/api/v1";
  const send = (path, method, body) => fetch(base + path, {
    method, headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const step = await database.lessonStep.findFirstOrThrow({ where: { revision: 1, position: 0 } });
  const attempt = {
    attempt_id: "11111111-1234-4000-8000-000000000001", sign_id: step.sign_id,
    lesson_id: step.lesson_id, lesson_revision: 1, skill: "expressive", outcome: "matched",
    occurred_at: "2026-01-01T12:00:00Z", assisted: false,
  };
  if (mode === "populate") {
    const response = await send("/me/progress/" + step.lesson_id, "PUT", {
      locked_revision: 1, current_position: 1, status: "in_progress",
    });
    assert.equal(response.status, 201);
    const editor = await database.user.findFirstOrThrow({ where: { role: "editor" } });
    await database.mediaAsset.create({ data: {
      sign_id: step.sign_id, kind: "poster", variant_label: "drill", bytes: 1n,
      object_key: "drill/poster", sha256: "ab".repeat(32), source: "Synthetic restore drill",
      rights_scope: "drill", reviewer: editor.id, reviewed_at: new Date(),
    } });
  }
  const receipt = await send("/me/attempts", "POST", attempt);
  assert.equal(receipt.status, mode === "populate" ? 201 : 200);
  assert.deepEqual(await receipt.json(), { attempt_id: attempt.attempt_id, outcome: attempt.outcome });
} finally {
  await app.close();
}
