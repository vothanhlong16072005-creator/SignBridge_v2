import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  createMockHandlers,
  MOCK_BASE_URL,
  PILOT_LESSON_ID,
  pilotSigns,
} from "@signbridge/api-sdk/mock";
import { replayAttempts, type Attempt } from "@signbridge/shared-domain";
import { createMobileApiClient } from "@/lib/api/client";
import { OfflineRepository } from "@/storage/offline-repository";
import type {
  SqliteConnection,
  SqliteExecutor,
  SqliteParam,
} from "@/storage/sqlite-executor";
import { SyncWorker } from "@/sync/sync-worker";

const server = setupServer(...createMockHandlers(MOCK_BASE_URL));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function createSqliteExecutor(): SqliteExecutor {
  const db = new DatabaseSync(":memory:");
  const toParams = (params?: readonly SqliteParam[]): SQLInputValue[] =>
    params ? [...params] : [];
  const conn: SqliteConnection = {
    execAsync: async (sql) => {
      db.exec(sql);
    },
    runAsync: async (sql, params) => {
      db.prepare(sql).run(...toParams(params));
    },
    getFirstAsync: async <T>(sql: string, params?: readonly SqliteParam[]) =>
      (db.prepare(sql).get(...toParams(params)) as T | undefined) ?? null,
    getAllAsync: async <T>(sql: string, params?: readonly SqliteParam[]) =>
      db.prepare(sql).all(...toParams(params)) as T[],
  };
  return {
    ...conn,
    withExclusiveTransactionAsync: async <T>(
      task: (txn: SqliteConnection) => Promise<T>,
    ): Promise<T> => {
      db.exec("BEGIN IMMEDIATE");
      try {
        const res = await task(conn);
        db.exec("COMMIT");
        return res;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    closeAsync: async () => {
      db.close();
    },
  };
}

describe("Task B2.6: Offline completion -> SyncWorker -> Web API deduplication", () => {
  it("syncs 1 offline lesson + camera attempt without duplicating XP or reviews on retry", async () => {
    const executor = createSqliteExecutor();
    const repo = new OfflineRepository(executor);
    await repo.init();

    const uid = "firebase-uid-s23";
    const signId = pilotSigns[0]!.id;
    const attemptId = "44444444-4444-4444-8444-444444444444";

    await repo.recordAttemptAndProgress({
      uid,
      attempt: {
        attempt_id: attemptId,
        sign_id: signId,
        lesson_id: PILOT_LESSON_ID,
        lesson_revision: 1,
        skill: "expressive",
        outcome: "matched",
        occurred_at: "2026-12-08T11:00:00.000Z",
        assisted: false,
        model_version: "asl-practice-baseline-1",
      },
      progressUpdate: {
        lessonId: PILOT_LESSON_ID,
        progress: {
          locked_revision: 1,
          current_position: 3,
          status: "completed",
        },
        totalSteps: 3,
      },
    });

    const receivedAttempts: Attempt[] = [];
    let attemptPostCount = 0;
    server.use(
      http.post(`${MOCK_BASE_URL}/me/attempts`, async ({ request }) => {
        attemptPostCount += 1;
        const body = (await request.json()) as Attempt;
        if (attemptPostCount === 1) {
          return HttpResponse.json(
            {
              error: {
                code: "UNAVAILABLE",
                message: "Transient 503",
                request_id: "s23-503",
              },
            },
            { status: 503 },
          );
        }
        receivedAttempts.push(body);
        return HttpResponse.json(
          { attempt_id: body.attempt_id, outcome: body.outcome },
          { status: 201 },
        );
      }),
    );

    const mobileClient = createMobileApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => "s23-real-token",
      sleep: async () => {},
    });

    const worker = new SyncWorker({
      repo,
      client: mobileClient,
      getActiveUid: () => uid,
      isOnline: () => true,
      sleep: async () => {},
    });

    const syncResult = await worker.syncNow();
    expect(syncResult.status).toBe("completed");
    expect(syncResult.attemptsSent).toBe(1);
    expect(syncResult.progressSynced).toBe(1);
    expect(receivedAttempts).toHaveLength(1);

    // Replaying the same attempt_id produces exact 1 turn (10 XP, 1 expressive review)
    const replayed = replayAttempts([
      ...receivedAttempts,
      ...receivedAttempts,
    ]);
    expect(replayed.xp).toBe(10);
    expect(replayed.reviews).toHaveLength(1);
    expect(replayed.reviews[0]?.skill).toBe("expressive");

    // Verify API progress read by Web client matches exact 1 completed lesson
    const webClient = createMobileApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => "s23-real-token",
      sleep: async () => {},
    });
    const webProgress = await webClient.progress();
    expect(webProgress.items).toHaveLength(1);
    expect(webProgress.items[0]).toMatchObject({
      lesson_id: PILOT_LESSON_ID,
      locked_revision: 1,
      current_position: 3,
      status: "completed",
    });

    await executor.closeAsync();
  });
});
