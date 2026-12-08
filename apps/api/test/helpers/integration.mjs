import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createClient } from "@signbridge/api-sdk";
import { createApp } from "../../dist/src/app.js";
import { Database } from "../../dist/src/auth/database.js";
import { FirebaseTokenVerifier } from "../../dist/src/auth/firebase-token-verifier.js";
import { ApiError } from "../../dist/src/http/api-error.js";

export const integrationSkip = process.env.TEST_DATABASE_URL ? false : "TEST_DATABASE_URL is required";

export async function integrationApp(t) {
  const databaseUrl = process.env.TEST_DATABASE_URL;
  if (!databaseUrl) throw new Error("TEST_DATABASE_URL is required");
  const previousUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = databaseUrl;
  const app = await createApp();
  const cleanups = [];
  t.after(async () => {
    try {
      for (const cleanup of cleanups.reverse()) await cleanup();
    } finally {
      await app.close();
      if (previousUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = previousUrl;
    }
  });
  const database = app.get(Database);
  const sessions = new Map();
  t.mock.method(app.get(FirebaseTokenVerifier), "verify", async token => {
    if (!sessions.has(token)) throw new ApiError(401, "UNAUTHENTICATED", "A valid ID token is required");
    return sessions.get(token);
  });
  await app.listen(0, "127.0.0.1");
  const baseUrl = (await app.getUrl()) + "/api/v1";
  const request = (path, { token, body, method, headers } = {}) => fetch(baseUrl + path, {
    method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...headers, ...(token && { authorization: "Bearer " + token }), ...(body !== undefined && { "content-type": "application/json" }) },
  });
  async function account(role = "learner", enrolled = true) {
    const uid = "integration-" + randomUUID();
    const row = enrolled
      ? await database.user.create({ data: { auth_subject: uid, display_name: "Integration learner", role } })
      : null;
    function device() {
      const token = randomUUID();
      sessions.set(token, uid);
      return {
        id: row?.id,
        request: (path, options) => request(path, { ...options, token }),
        sdk: createClient({ baseUrl, token: () => token }),
      };
    }
    return { ...device(), device };
  }
  return { database, request, account, sdk: createClient({ baseUrl }), onCleanup: callback => cleanups.push(callback) };
}
