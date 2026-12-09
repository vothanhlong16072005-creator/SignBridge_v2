import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { test } from "node:test";
import { contracts } from "@signbridge/api-sdk";
import { PILOT_LESSON_ID } from "@signbridge/api-sdk/mock";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

test("adaptive recommendations and RAG ASL assistant work end-to-end with account isolation", { skip: integrationSkip }, async t => {
  const previousAiUrl = process.env.AI_SERVICE_URL;
  let capturedContextCount = 0;

  const mockAiServer = createServer((req, res) => {
    let raw = "";
    req.on("data", chunk => { raw += chunk; });
    req.on("end", () => {
      if (req.url === "/internal/assistant/chat") {
        const body = JSON.parse(raw);
        capturedContextCount = Array.isArray(body.context_signs) ? body.context_signs.length : 0;
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({
          reply: `Mock RAG reply matched ${capturedContextCount} published sign(s).`,
          provider: "fallback",
        }));
        return;
      }
      res.writeHead(404).end();
    });
  });

  await new Promise(resolve => mockAiServer.listen(0, "127.0.0.1", resolve));
  const address = mockAiServer.address();
  if (!address || typeof address === "string") throw new Error("Expected mock AI port");
  process.env.AI_SERVICE_URL = `http://127.0.0.1:${address.port}`;

  const { database, account } = await integrationApp(t);
  const [alice, bob] = await Promise.all([account("learner"), account("learner")]);

  t.after(async () => {
    await new Promise(resolve => mockAiServer.close(resolve));
    if (previousAiUrl === undefined) delete process.env.AI_SERVICE_URL;
    else process.env.AI_SERVICE_URL = previousAiUrl;
  });

  try {
    // 1. Learning profile defaults + save + isolation
    const initialProfile = contracts.learningProfileResult.parse(await alice.sdk.learningProfile());
    assert.equal(initialProfile.daily_goal_xp, 30);
    assert.equal(initialProfile.level, "beginner");

    const updatedProfile = contracts.learningProfileResult.parse(await alice.sdk.saveLearningProfile({
      daily_goal_xp: 60,
      level: "intermediate",
      preferred_topics: ["food", "Food"],
      placement_score: 4,
    }));
    assert.equal(updatedProfile.daily_goal_xp, 60);
    assert.deepEqual(updatedProfile.preferred_topics, ["food"]);
    assert.equal((await bob.sdk.learningProfile()).level, "beginner");

    // 2. Adaptive recommendations rank active/preferred lessons
    await alice.sdk.saveProgress(PILOT_LESSON_ID, {
      locked_revision: 1,
      current_position: 1,
      status: "in_progress",
    });
    const rec = contracts.recommendationsResult.parse(await alice.sdk.recommendations());
    assert.equal(rec.level, "intermediate");
    assert.equal(rec.recommended_daily_xp, 60);
    assert.ok(rec.recommendations.length >= 1);
    assert.equal(rec.recommendations[0].lesson_id, PILOT_LESSON_ID);
    assert.equal(rec.recommendations[0].priority, "high");

    // 3. RAG Assistant retrieves published DB signs and returns referenced_signs
    const chat = contracts.assistantChatResult.parse(await alice.sdk.assistantChat({
      message: "Ký hiệu nước (water) làm thế nào?",
      locale: "vi",
    }));
    assert.ok(capturedContextCount >= 1);
    assert.ok(chat.referenced_signs.some(s => s.gloss.toLowerCase() === "water"));
    assert.ok(chat.reply.includes("Mock RAG reply"));
  } finally {
    await database.userLessonProgress.deleteMany({ where: { user_id: { in: [alice.id, bob.id] } } });
    await database.userLearningProfile.deleteMany({ where: { user_id: { in: [alice.id, bob.id] } } });
    await database.user.deleteMany({ where: { id: { in: [alice.id, bob.id] } } });
  }
});

