import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  createMockHandlers,
  MOCK_BASE_URL,
  PILOT_LESSON_ID,
  PILOT_PACK_ID,
  pilotSigns,
} from "@signbridge/api-sdk/mock";
import { createMobileApiClient } from "@/lib/api/client";
import { OfflineRepository } from "@/storage/offline-repository";
import {
  cleanupOrphanedPacks,
  downloadAndActivatePack,
  type PackFileSystem,
} from "@/storage/pack-downloader";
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

function createNodeSqliteExecutor(): SqliteExecutor {
  const db = new DatabaseSync(":memory:");

  const toSqlParams = (params?: readonly SqliteParam[]): SQLInputValue[] =>
    params ? [...params] : [];

  const conn: SqliteConnection = {
    execAsync: async (sql) => {
      db.exec(sql);
    },
    runAsync: async (sql, params) => {
      const stmt = db.prepare(sql);
      stmt.run(...toSqlParams(params));
    },
    getFirstAsync: async <T>(sql: string, params?: readonly SqliteParam[]) => {
      const stmt = db.prepare(sql);
      const row = stmt.get(...toSqlParams(params)) as T | undefined;
      return row ?? null;
    },
    getAllAsync: async <T>(sql: string, params?: readonly SqliteParam[]) => {
      const stmt = db.prepare(sql);
      return stmt.all(...toSqlParams(params)) as T[];
    },
  };

  return {
    ...conn,
    withExclusiveTransactionAsync: async <T>(
      task: (txn: SqliteConnection) => Promise<T>,
    ): Promise<T> => {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = await task(conn);
        db.exec("COMMIT");
        return result;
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

function createNodePackFileSystem(
  rootDir: string,
  remoteBlobs: Map<string, Buffer>,
  onDownload?: (url: string) => void,
): PackFileSystem {
  const toFsPath = (uri: string): string => {
    if (uri.startsWith(rootDir)) return uri;
    return path.join(rootDir, uri);
  };

  return {
    joinUri: (...segments) => path.join(rootDir, ...segments),
    getRootUri: () => rootDir,
    ensureDir: async (dirUri) => {
      fs.mkdirSync(toFsPath(dirUri), { recursive: true });
    },
    exists: async (uri) => fs.existsSync(toFsPath(uri)),
    downloadToFile: async (url, targetFileUri) => {
      onDownload?.(url);
      const blob = remoteBlobs.get(url);
      if (!blob) {
        throw new Error(`404 Remote blob not found: ${url}`);
      }
      const target = toFsPath(targetFileUri);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, blob);
    },
    getFileSize: async (fileUri) => fs.statSync(toFsPath(fileUri)).size,
    sha256File: async (fileUri) => {
      const data = fs.readFileSync(toFsPath(fileUri));
      return crypto.createHash("sha256").update(data).digest("hex");
    },
    readTextFile: async (fileUri) => fs.readFileSync(toFsPath(fileUri), "utf8"),
    moveDirAtomic: async (sourceDirUri, targetDirUri) => {
      const src = toFsPath(sourceDirUri);
      const dst = toFsPath(targetDirUri);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      if (fs.existsSync(dst)) {
        fs.rmSync(dst, { recursive: true, force: true });
      }
      fs.renameSync(src, dst);
    },
    deleteDirIfExists: async (dirUri) => {
      const target = toFsPath(dirUri);
      if (fs.existsSync(target)) {
        fs.rmSync(target, { recursive: true, force: true });
      }
    },
    listSubdirs: async (dirUri) => {
      const target = toFsPath(dirUri);
      if (!fs.existsSync(target)) return [];
      return fs
        .readdirSync(target, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => path.join(target, d.name));
    },
  };
}

function sha256(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

describe("Task B2.4: Offline SQLite outbox, staging atomic pack swap, and SyncWorker", () => {
  it("handles crash mid-download, cleans staging/orphans on restart, and preserves prior active pack", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sb-pack-test-"));
    const executor = createNodeSqliteExecutor();
    const repo = new OfflineRepository(executor);
    await repo.init();

    const videoV1 = Buffer.from("video-v1-bytes");
    const videoV2 = Buffer.from("video-v2-bytes");
    const tfliteV2 = Buffer.from("tflite-v2-model");
    const labelsV2 = Buffer.from(JSON.stringify(["APPLE", "BIRD", "BOOK"]));
    const modelManifestV2 = Buffer.from(
      JSON.stringify({
        version: "litert-v2",
        task: "practice",
        kind: "trained",
        runtime: "litert",
        license: "Apache-2.0",
        artifact: {
          uri: "https://cdn.test/models/v2/model.tflite",
          sha256: sha256(tfliteV2),
          bytes: tfliteV2.length,
        },
        label_map: {
          uri: "https://cdn.test/models/v2/labels.json",
          sha256: sha256(labelsV2),
          bytes: labelsV2.length,
        },
        golden: {
          uri: "https://cdn.test/models/v2/golden.json",
          sha256: sha256(Buffer.from("{}")),
          bytes: 2,
        },
        landmark_indices: [0, 1, 2],
        input_shape: [16, 3, 3],
        output_classes: 3,
        coordinate_axes: "xyz",
        frame_sampling: "uniform_endpoints",
        normalization: "identity",
        mirror: "unmirror_x",
        padding: "zero_end",
        missing_value_fill: 0,
        confidence_threshold: 0.7,
        benchmarked_devices: ["Galaxy S23"],
      }),
    );

    const remoteBlobs = new Map<string, Buffer>([
      ["https://cdn.test/assets/v1/apple.mp4", videoV1],
      ["https://cdn.test/assets/v2/apple.mp4", videoV2],
      ["https://cdn.test/models/v2/litert.json", modelManifestV2],
      ["https://cdn.test/models/v2/model.tflite", tfliteV2],
      ["https://cdn.test/models/v2/labels.json", labelsV2],
    ]);

    let activeRevisionResponse = 1;
    server.use(
      http.get(`${MOCK_BASE_URL}/packs/${PILOT_PACK_ID}/manifest`, () => {
        if (activeRevisionResponse === 1) {
          return HttpResponse.json({
            pack_id: PILOT_PACK_ID,
            revision: 1,
            bytes: videoV1.length,
            assets: [
              {
                uri: "https://cdn.test/assets/v1/apple.mp4",
                bytes: videoV1.length,
                sha256: sha256(videoV1),
              },
            ],
            model_manifest: {
              version: "wave0-pilot",
              uri: null,
              fixture_only: true,
            },
          });
        }
        return HttpResponse.json({
          pack_id: PILOT_PACK_ID,
          revision: 2,
          bytes: videoV2.length + tfliteV2.length + labelsV2.length,
          assets: [
            {
              uri: "https://cdn.test/assets/v2/apple.mp4",
              bytes: videoV2.length,
              sha256: sha256(videoV2),
            },
          ],
          model_manifest: {
            version: "litert-v2",
            uri: "https://cdn.test/models/v2/onnx.json",
            fixture_only: false,
            manifests_by_runtime: {
              onnx: "https://cdn.test/models/v2/onnx.json",
              litert: "https://cdn.test/models/v2/litert.json",
            },
          },
        });
      }),
    );

    const client = createMobileApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => "token-uid-a",
      sleep: async () => {},
    });

    // Step 1: Download & activate v1 cleanly
    const fsGood = createNodePackFileSystem(tmpRoot, remoteBlobs);
    const v1Result = await downloadAndActivatePack({
      uid: "uid-A",
      packId: PILOT_PACK_ID,
      client,
      repo,
      fs: fsGood,
    });
    expect(v1Result.revision).toBe(1);
    expect((await repo.getActivePack("uid-A", PILOT_PACK_ID))?.activeRevision).toBe(1);

    // Step 2: Simulate crash mid-download of v2 right when fetching model.tflite
    activeRevisionResponse = 2;
    const fsCrash = createNodePackFileSystem(tmpRoot, remoteBlobs, (url) => {
      if (url.endsWith("model.tflite")) {
        throw new Error("Simulated power loss crash mid-download");
      }
    });

    await expect(
      downloadAndActivatePack({
        uid: "uid-A",
        packId: PILOT_PACK_ID,
        client,
        repo,
        fs: fsCrash,
      }),
    ).rejects.toThrow("Simulated power loss crash mid-download");

    // Active pointer MUST still be v1 and staging directory exists before cleanup
    expect((await repo.getActivePack("uid-A", PILOT_PACK_ID))?.activeRevision).toBe(1);
    expect(fs.existsSync(path.join(tmpRoot, "staging", PILOT_PACK_ID, "2"))).toBe(true);

    // Create an orphaned pack directory 999 that is not committed in SQLite
    fs.mkdirSync(path.join(tmpRoot, "packs", PILOT_PACK_ID, "999"), {
      recursive: true,
    });

    // Step 3: Startup cleanup removes staging and orphan 999 while keeping v1 intact
    const cleanup = await cleanupOrphanedPacks(repo, fsGood);
    expect(cleanup.cleanedStaging).toBe(true);
    expect(cleanup.removedOrphanRevisions).toEqual([`${PILOT_PACK_ID}/999`]);
    expect(fs.existsSync(path.join(tmpRoot, "packs", PILOT_PACK_ID, "1"))).toBe(true);

    // Step 4: Retry v2 download cleanly -> selects manifests_by_runtime.litert & activates v2
    const v2Result = await downloadAndActivatePack({
      uid: "uid-A",
      packId: PILOT_PACK_ID,
      client,
      repo,
      fs: fsGood,
    });
    expect(v2Result.revision).toBe(2);
    expect(v2Result.verifiedFiles).toBe(3);
    expect(v2Result.modelUri).toContain("model.tflite");
    expect(v2Result.labelsUri).toContain("labels.json");
    expect((await repo.getActivePack("uid-A", PILOT_PACK_ID))?.activeRevision).toBe(2);

    await executor.closeAsync();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it("isolates storage by firebase_uid (A <-> B) and syncs offline outbox only for active uid", async () => {
    const executor = createNodeSqliteExecutor();
    const repo = new OfflineRepository(executor);
    await repo.init();

    const signId = pilotSigns[0]!.id;
    const attemptAId = "11111111-1111-4111-8111-111111111111";
    const attemptBId = "22222222-2222-4222-8222-222222222222";

    await repo.recordAttemptAndProgress({
      uid: "uid-A",
      attempt: {
        attempt_id: attemptAId,
        sign_id: signId,
        lesson_id: PILOT_LESSON_ID,
        lesson_revision: 1,
        skill: "receptive",
        outcome: "matched",
        occurred_at: "2026-12-08T10:00:00.000Z",
        assisted: false,
        model_version: "wave0-pilot",
      },
      progressUpdate: {
        lessonId: PILOT_LESSON_ID,
        progress: {
          locked_revision: 1,
          current_position: 1,
          status: "in_progress",
        },
        totalSteps: 3,
      },
    });

    await repo.recordAttemptAndProgress({
      uid: "uid-B",
      attempt: {
        attempt_id: attemptBId,
        sign_id: signId,
        lesson_id: PILOT_LESSON_ID,
        lesson_revision: 1,
        skill: "expressive",
        outcome: "matched",
        occurred_at: "2026-12-08T10:05:00.000Z",
        assisted: false,
        model_version: "wave0-pilot",
      },
    });

    const sentByToken: Array<{ token: string; attemptId: string }> = [];
    server.use(
      http.post(`${MOCK_BASE_URL}/me/attempts`, async ({ request }) => {
        const body = (await request.json()) as { attempt_id: string; outcome: string };
        const auth = request.headers.get("Authorization") ?? "";
        sentByToken.push({ token: auth, attemptId: body.attempt_id });
        return HttpResponse.json(
          { attempt_id: body.attempt_id, outcome: body.outcome },
          { status: 201 },
        );
      }),
    );

    let activeUid: string | null = "uid-B";
    let online = false;

    const client = createMobileApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => (activeUid === "uid-A" ? "token-A" : "token-B"),
      sleep: async () => {},
    });

    const worker = new SyncWorker({
      repo,
      client,
      getActiveUid: () => activeUid,
      isOnline: () => online,
      sleep: async () => {},
    });

    // Offline: nothing sent
    const offlineRun = await worker.syncNow();
    expect(offlineRun.status).toBe("offline");
    expect(offlineRun.attemptsRemaining).toBe(1);
    expect(sentByToken).toHaveLength(0);

    // Online as uid-B: ONLY uid-B's attempt is sent, uid-A stays untouched
    online = true;
    const runB = await worker.syncNow();
    expect(runB.status).toBe("completed");
    expect(runB.attemptsSent).toBe(1);
    expect(sentByToken).toEqual([{ token: "Bearer token-B", attemptId: attemptBId }]);
    expect(await repo.getOutboxStats("uid-B")).toEqual({
      pending: 0,
      sent: 1,
      rejected: 0,
    });
    expect(await repo.getOutboxStats("uid-A")).toEqual({
      pending: 1,
      sent: 0,
      rejected: 0,
    });

    // Switch back to uid-A and sync
    activeUid = "uid-A";
    const runA = await worker.syncNow();
    expect(runA.status).toBe("completed");
    expect(runA.attemptsSent).toBe(1);
    expect(runA.progressSynced).toBe(1);
    expect(sentByToken[1]).toEqual({ token: "Bearer token-A", attemptId: attemptAId });
    expect((await repo.getProgress("uid-A", PILOT_LESSON_ID))?.dirty).toBe(false);

    await executor.closeAsync();
  });

  it("preserves attempt_id UUID v4 across timeout retries and reconciles 409 REVISION_CONFLICT", async () => {
    const executor = createNodeSqliteExecutor();
    const repo = new OfflineRepository(executor);
    await repo.init();

    const signId = pilotSigns[0]!.id;
    const attemptId = "33333333-3333-4333-8333-333333333333";

    await repo.recordAttemptAndProgress({
      uid: "uid-timeout",
      attempt: {
        attempt_id: attemptId,
        sign_id: signId,
        lesson_id: PILOT_LESSON_ID,
        lesson_revision: 1,
        skill: "receptive",
        outcome: "matched",
        occurred_at: "2026-12-08T10:10:00.000Z",
        assisted: false,
        model_version: "wave0-pilot",
      },
      progressUpdate: {
        lessonId: PILOT_LESSON_ID,
        progress: {
          locked_revision: 1,
          current_position: 1,
          status: "in_progress",
        },
        totalSteps: 3,
      },
    });

    const seenAttemptIds: string[] = [];
    let attemptCalls = 0;

    server.use(
      http.post(`${MOCK_BASE_URL}/me/attempts`, async ({ request }) => {
        const body = (await request.json()) as { attempt_id: string; outcome: string };
        seenAttemptIds.push(body.attempt_id);
        return HttpResponse.json(
          { attempt_id: body.attempt_id, outcome: body.outcome },
          { status: 201 },
        );
      }),
      http.put(`${MOCK_BASE_URL}/me/progress/${PILOT_LESSON_ID}`, () =>
        HttpResponse.json(
          {
            error: {
              code: "REVISION_CONFLICT",
              message: "Conflict",
              request_id: "mob-rev-409",
              state: {
                lesson_id: PILOT_LESSON_ID,
                locked_revision: 1,
                current_position: 2,
                status: "in_progress",
                updated_at: "2026-12-08T10:11:00.000Z",
              },
            },
          },
          { status: 409 },
        ),
      ),
    );

    const client = createMobileApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => "token-timeout",
      sleep: async () => {},
      fetch: async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.endsWith("/me/attempts")) {
          attemptCalls += 1;
          if (attemptCalls === 1) {
            const parsed = JSON.parse(String(init?.body ?? "{}")) as {
              attempt_id: string;
            };
            seenAttemptIds.push(parsed.attempt_id);
            const timeoutErr = new Error("Request timed out");
            timeoutErr.name = "TimeoutError";
            throw timeoutErr;
          }
        }
        return fetch(input, init);
      },
    });

    const worker = new SyncWorker({
      repo,
      client,
      getActiveUid: () => "uid-timeout",
      isOnline: () => true,
      baseDelayMs: 10,
      sleep: async () => {},
    });

    const result = await worker.syncNow();
    expect(result.status).toBe("completed");
    expect(result.attemptsSent).toBe(1);
    expect(result.progressSynced).toBe(1);
    expect(seenAttemptIds).toEqual([attemptId, attemptId]);

    const reconciled = await repo.getProgress("uid-timeout", PILOT_LESSON_ID);
    expect(reconciled?.current_position).toBe(2);
    expect(reconciled?.dirty).toBe(false);

    await executor.closeAsync();
  });

  it("resolves root-relative pack URIs and relative runtime bundle filenames, and rejects corrupted SHA-256", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sb-pack-rel-"));
    const executor = createNodeSqliteExecutor();
    const repo = new OfflineRepository(executor);
    await repo.init();

    const apiOrigin = "http://127.0.0.1:3001";
    const apiBaseUrl = `${apiOrigin}/api/v1`;
    const assetBytes = Buffer.from("video-relative-bytes");
    const tfliteBytes = Buffer.from("tflite-relative-bytes");
    const labelsBytes = Buffer.from(JSON.stringify(["APPLE", "BIRD"]));
    const manifestJson = Buffer.from(
      JSON.stringify({
        version: "asl-practice-popsign-1",
        task: "practice",
        kind: "trained",
        runtime: "litert",
        license: "Apache-2.0",
        artifact: { uri: "practice.tflite", sha256: sha256(tfliteBytes), bytes: tfliteBytes.length },
        label_map: { uri: "labels.json", sha256: sha256(labelsBytes), bytes: labelsBytes.length },
        golden: { uri: "golden_fixtures.json", sha256: sha256(Buffer.from("{}")), bytes: 2 },
        landmark_indices: [0, 1],
        input_shape: [4, 2, 3],
        output_classes: 2,
        coordinate_axes: "xyz",
        frame_sampling: "uniform_endpoints",
        normalization: "identity",
        mirror: "unmirror_x",
        padding: "zero_end",
        missing_value_fill: 0,
        confidence_threshold: 0.7,
        benchmarked_devices: [],
      }),
    );

    const remoteBlobs = new Map<string, Buffer>([
      [`${apiOrigin}/api/v1/packs/${PILOT_PACK_ID}/revisions/3/assets/11111111-1111-4111-8111-111111111111`, assetBytes],
      [`${apiOrigin}/api/v1/packs/${PILOT_PACK_ID}/models/asl-practice-popsign-1/manifest-litert.json`, manifestJson],
      [`${apiOrigin}/api/v1/packs/${PILOT_PACK_ID}/models/asl-practice-popsign-1/practice.tflite`, tfliteBytes],
      [`${apiOrigin}/api/v1/packs/${PILOT_PACK_ID}/models/asl-practice-popsign-1/labels.json`, labelsBytes],
    ]);

    server.use(
      http.get(`${apiBaseUrl}/lessons`, () =>
        HttpResponse.json({ items: [], next_cursor: null }),
      ),
      http.get(`${apiBaseUrl}/packs/${PILOT_PACK_ID}/manifest`, () =>
        HttpResponse.json({
          pack_id: PILOT_PACK_ID,
          revision: 3,
          bytes: assetBytes.length,
          assets: [
            {
              uri: `/api/v1/packs/${PILOT_PACK_ID}/revisions/3/assets/11111111-1111-4111-8111-111111111111`,
              bytes: assetBytes.length,
              sha256: sha256(assetBytes),
            },
          ],
          model_manifest: {
            version: "asl-practice-popsign-1",
            uri: `/api/v1/packs/${PILOT_PACK_ID}/models/asl-practice-popsign-1/manifest-onnx.json`,
            fixture_only: false,
            manifests_by_runtime: {
              onnx: `/api/v1/packs/${PILOT_PACK_ID}/models/asl-practice-popsign-1/manifest-onnx.json`,
              litert: `/api/v1/packs/${PILOT_PACK_ID}/models/asl-practice-popsign-1/manifest-litert.json`,
            },
          },
        }),
      ),
    );

    const client = createMobileApiClient({
      baseUrl: apiBaseUrl,
      token: () => "token-rel",
      sleep: async () => {},
    });

    // Corrupted bytes should fail SHA-256 verification and never commit SQLite active pack
    const corruptedBlobs = new Map(remoteBlobs);
    corruptedBlobs.set(
      `${apiOrigin}/api/v1/packs/${PILOT_PACK_ID}/revisions/3/assets/11111111-1111-4111-8111-111111111111`,
      Buffer.from("corrupted-pack-bytes"),
    );
    await expect(
      downloadAndActivatePack({
        uid: "uid-rel",
        packId: PILOT_PACK_ID,
        baseUrl: apiBaseUrl,
        client,
        repo,
        fs: createNodePackFileSystem(tmpRoot, corruptedBlobs),
      }),
    ).rejects.toThrow();
    expect(await repo.getActivePack("uid-rel", PILOT_PACK_ID)).toBeNull();

    // Valid relative resolution activates v3
    const res = await downloadAndActivatePack({
      uid: "uid-rel",
      packId: PILOT_PACK_ID,
      baseUrl: apiBaseUrl,
      client,
      repo,
      fs: createNodePackFileSystem(tmpRoot, remoteBlobs),
    });
    expect(res.revision).toBe(3);
    expect(res.verifiedFiles).toBe(3);
    expect(res.modelUri).toContain("practice.tflite");

    await executor.closeAsync();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });
});
