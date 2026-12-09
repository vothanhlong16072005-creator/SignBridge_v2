import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

const point = [0.234567891, 0.5, 0];
const frame = Array.from({ length: 543 }, () => point);
const body = { model_version: "asl-fs-en-v1", schema_version: "holistic-543", landmarks: [frame, frame] };

test("healthz, readyz and fingerspelling enforce auth, consent, shape validation and privacy",
  { skip: integrationSkip }, async t => {
    const server = createServer(async (req, res) => {
      assert.equal(req.url, "/internal/fingerspelling");
      let text = "";
      for await (const chunk of req) text += chunk;
      const payload = JSON.parse(text);
      const weak = payload.landmarks.every(f => f[522][0] === 0 && f[522][1] === 0);
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
        model_version: "asl-fs-en-v1",
        status: weak ? "insufficient_signal" : "matched",
        text: weak ? "" : "MAI",
        confidence: weak ? 0 : 0.96,
      }));
    }).listen(0, "127.0.0.1");
    await once(server, "listening");
    const oldAi = process.env.AI_SERVICE_URL;
    process.env.AI_SERVICE_URL = `http://127.0.0.1:${server.address().port}`;
    t.after(async () => {
      if (oldAi === undefined) delete process.env.AI_SERVICE_URL; else process.env.AI_SERVICE_URL = oldAi;
      await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    });

    const { account, request } = await integrationApp(t);
    const learner = await account();

    const h = await request("/healthz");
    assert.equal(h.status, 200);
    assert.ok(h.headers.get("x-request-id"));
    assert.equal((await h.json()).status, "ok");

    const r = await request("/readyz");
    assert.equal(r.status, 200);
    assert.equal((await r.json()).database, "ok");

    assert.equal((await request("/fingerspelling", { method: "POST", body })).status, 401);
    await assert.rejects(learner.sdk.fingerspelling(body), { status: 403, code: "CONSENT_REQUIRED" });

    await learner.sdk.setConsent("reverse_landmarks", { scope_key: "account", terms_version: "v1", granted: true });

    const invalid = await learner.request("/fingerspelling", { method: "POST", body: { ...body, landmarks: [[point]] } });
    assert.equal(invalid.status, 422);
    assert.ok(!(await invalid.text()).includes("0.234567891"));

    const matched = await learner.sdk.fingerspelling(body);
    assert.equal(matched.status, "matched");
    assert.equal(matched.text, "MAI");

    const zeroFrame = Array.from({ length: 543 }, () => [0, 0, 0]);
    const weak = await learner.sdk.fingerspelling({ ...body, landmarks: [zeroFrame, zeroFrame] });
    assert.equal(weak.status, "insufficient_signal");
    assert.equal(weak.text, "");
  });

