import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { contracts } from "@signbridge/api-sdk";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

test("Studio authenticates, preserves token intent and returns editable tokens when private inference fails",
  { skip: integrationSkip }, async t => {
    let mode = "ok";
    let calls = 0;
    const server = createServer(async (req, res) => {
      calls++;
      assert.equal(req.url, "/internal/studio/compose");
      assert.equal(req.headers.authorization, undefined);
      if (mode === "timeout") return;
      if (mode === "unavailable") { res.writeHead(503).end("private-upstream-detail"); return; }
      let text = "";
      for await (const chunk of req) text += chunk;
      const { tokens } = JSON.parse(text);
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
        request_id: randomUUID(), tokens, status: "ok", sentence: "Mai không đi ngày mai sao?", fallback_reason: null,
      }));
    }).listen(0, "127.0.0.1");
    await once(server, "listening");
    const oldUrl = process.env.AI_SERVICE_URL, oldTimeout = process.env.AI_TIMEOUT_MS;
    process.env.AI_SERVICE_URL = "http://127.0.0.1:" + server.address().port;
    process.env.AI_TIMEOUT_MS = "350";
    t.after(async () => {
      if (oldUrl === undefined) delete process.env.AI_SERVICE_URL; else process.env.AI_SERVICE_URL = oldUrl;
      if (oldTimeout === undefined) delete process.env.AI_TIMEOUT_MS; else process.env.AI_TIMEOUT_MS = oldTimeout;
      await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
    });
    const { account, request } = await integrationApp(t);
    const user = await account();
    const url = "/studio/compose";
    const body = { tokens: ["FS:Mai", "NOT", "GO", "TOMORROW", "?"], locale: "vi" };
    const post = payload => user.request(url, { method: "POST", body: payload });
    assert.equal((await request(url, { method: "POST", body })).status, 401);
    for (const tokens of [[], [" "], Array(65).fill("A")]) assert.equal((await post({ tokens })).status, 422);
    assert.equal(calls, 0);
    const ok = await post(body);
    assert.equal(ok.status, 200);
    assert.equal(contracts.studioComposeResult.parse(await ok.json()).sentence, "Mai không đi ngày mai sao?");
    for (mode of ["timeout", "unavailable"]) {
      const response = await post(body);
      assert.equal(response.status, 200);
      const result = contracts.studioComposeResult.parse(await response.json());
      assert.equal(result.status, "fallback");
      assert.deepEqual(result.tokens, body.tokens);
      assert.equal(result.sentence, null);
      assert.ok(!JSON.stringify(result).includes("private-upstream-detail"));
    }
  });
