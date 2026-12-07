import assert from "node:assert/strict";
import { test } from "node:test";
import { createApp } from "../dist/src/app.js";
import { contracts } from "@signbridge/api-sdk";

test("the API wraps unknown routes and malformed JSON without reflecting request data", async () => {
  const app = await createApp();
  try {
    await app.listen(0, "127.0.0.1");
    const url = await app.getUrl();
    for (const [path, options, status] of [
      ["/api/v1/private-input", {}, 404],
      ["/api/v1/private-input", {
        method: "POST", headers: { "content-type": "application/json" }, body: 'private-input',
      }, 400],
    ]) {
      const response = await fetch(url + path, options);
      const raw = await response.text();
      const { error } = contracts.errorEnvelope.parse(JSON.parse(raw));
      assert.equal(response.status, status);
      assert.equal(error.request_id, response.headers.get("x-request-id"));
      assert.equal(raw.includes("private-input"), false);
    }
  } finally {
    await app.close();
  }
});
