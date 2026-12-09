import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { registerReverse } from "../dist/src/reverse-search/register.js";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

const version = "asl-practice-popsign-1";
const point = [0.123456789, 0.6, 0];
const frame = Array.from({ length: 543 }, () => point);
const body = { model_version: version, schema_version: "holistic-543", landmarks: Array(12).fill(frame) };

test("reverse inference gates, published mappings and owner-scoped feedback", { skip: integrationSkip }, async t => {
  const service = createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    const payload = JSON.parse(text);
    const weak = payload.landmarks.length < 2;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ model_version: version, status: weak ? "insufficient_signal" : "matched",
      candidates: weak ? [] : [{ label_index: 0, score: 0.8 }, { label_index: 1, score: 0.1 }] }));
  }).listen(0, "127.0.0.1");
  await once(service, "listening");
  t.after(() => new Promise(resolve => { service.close(resolve); service.closeAllConnections(); }));
  const env = { AI_SERVICE_URL: "http://127.0.0.1:" + service.address().port,
    MODEL_ARTIFACT_ROOT: fileURLToPath(new URL("../../../ml-studio/artifacts", import.meta.url)),
    REVERSE_MAX_BYTES: "262144", REVERSE_REQUESTS_PER_MINUTE: "3" };
  for (const [key, value] of Object.entries(env)) {
    const old = process.env[key];
    t.after(() => { if (old === undefined) delete process.env[key]; else process.env[key] = old; });
    process.env[key] = value;
  }
  const { database, account, request, onCleanup } = await integrationApp(t);
  await registerReverse(database);
  const [a, b] = await Promise.all([account(), account()]);
  const url = "/reverse-search";
  const post = (actor, payload = body) => actor.request(url, { method: "POST", body: payload });
  const grant = flag => a.sdk.setConsent("reverse_landmarks", { scope_key: "account", terms_version: "v1", granted: flag });
  assert.equal((await request(url, { method: "POST", body })).status, 401);
  for (const state of ["missing", "revoked", "expired"]) {
    if (state !== "missing") await grant(true);
    if (state === "revoked") await grant(false);
    if (state === "expired") {
      await database.$executeRaw`UPDATE user_consents SET granted_at = now() - interval '2 days',
        expires_at = now() - interval '1 day' WHERE user_id = ${a.id}::uuid AND revoked_at IS NULL`;
    }
    const response = await post(a);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, "CONSENT_REQUIRED");
  }
  await grant(true);
  const logs = [];
  for (const stream of [process.stdout, process.stderr]) {
    const write = stream.write.bind(stream);
    t.mock.method(stream, "write", (chunk, ...args) => {
      logs.push(String(chunk).includes("0.123456789"));
      return write(chunk, ...args);
    });
  }
  const invalid = await post(a, { ...body, landmarks: [[point]] });
  assert.equal(invalid.status, 422);
  const error = await invalid.json();
  assert.equal(error.error.code, "INVALID_LANDMARK_SHAPE");
  assert.ok(!JSON.stringify(error).includes("0.123456789"));
  assert.equal((await post(a, { ...body, landmarks: Array(40).fill(frame) })).status, 413);
  const mappings = await database.modelLabel.findMany({ where: { version }, orderBy: { label_index: "asc" } });
  await database.sign.update({ where: { id: mappings[1].sign_id }, data: { status: "retired" } });
  onCleanup(() => database.sign.update({ where: { id: mappings[1].sign_id }, data: { status: "published" } }));
  const result = await post(a);
  assert.equal(result.status, 200);
  const { request_id, candidates } = await result.json();
  assert.deepEqual(candidates, [{ sign_id: mappings[0].sign_id, score: 0.8 }]);
  const feedback = (actor, selected_sign_id, id = request_id) =>
    actor.request(url + "/" + id + "/feedback", { method: "POST", body: { selected_sign_id } });
  assert.equal((await feedback(b, null)).status, 404);
  assert.equal((await feedback(a, mappings[1].sign_id)).status, 422);
  const retries = await Promise.all([feedback(a, candidates[0].sign_id), feedback(a, candidates[0].sign_id)]);
  assert.deepEqual(retries.map(r => r.status).sort(), [200, 201]);
  assert.equal((await feedback(a, null)).status, 409);
  const weak = await (await post(a, { ...body, landmarks: [frame] })).json();
  assert.equal(weak.status, "insufficient_signal");
  assert.equal((await feedback(a, null, weak.request_id)).status, 201);
  assert.equal((await post(a)).status, 200);
  assert.equal((await post(a)).status, 429);
  assert.equal(await database.userConsent.count({ where: { user_id: a.id, purpose: "training_contribution" } }), 0);
  await database.reverseRequest.update({ where: { id: request_id }, data: { expires_at: new Date(0) } });
  assert.equal((await feedback(a, candidates[0].sign_id)).status, 410);
  assert.ok(logs.every(leaked => !leaked));
});
