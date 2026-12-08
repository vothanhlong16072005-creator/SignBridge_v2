import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import {
  attemptSchema,
  mergeProgress,
  progressSchema,
  type Attempt,
  type Progress,
} from "@signbridge/shared-domain";
import { OFFLINE_SCHEMA_SQL } from "@/storage/schema";
import type { SqliteConnection, SqliteExecutor } from "@/storage/sqlite-executor";

type LessonDetail = z.infer<typeof contracts.lessonDetail>;
type SignDetail = z.infer<typeof contracts.signDetail>;
type PackManifest = z.infer<typeof contracts.packManifest>;

export interface ActivePackRecord {
  firebaseUid: string;
  packId: string;
  activeRevision: number;
  packDirUri: string;
  modelVersion: string;
  modelUri: string | null;
  labelsUri: string | null;
  manifest: PackManifest;
  activatedAt: string;
}

export interface StoredLessonProgress extends Progress {
  firebaseUid: string;
  lessonId: string;
  updatedAt: string;
  dirty: boolean;
}

export interface OutboxAttemptRecord {
  attemptId: string;
  firebaseUid: string;
  payload: Attempt;
  status: "pending" | "sent" | "rejected";
  retryCount: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CachedSignRecord {
  sign: SignDetail;
  localVideoUri: string | null;
  localPosterUri: string | null;
}

interface ActivePackRow {
  firebase_uid: string;
  pack_id: string;
  active_revision: number;
  pack_dir_uri: string;
  model_version: string;
  model_uri: string | null;
  labels_uri: string | null;
  manifest_json: string;
  activated_at: string;
}

interface ProgressRow {
  firebase_uid: string;
  lesson_id: string;
  locked_revision: number;
  current_position: number;
  status: "in_progress" | "completed";
  updated_at: string;
  dirty: number;
}

interface OutboxRow {
  attempt_id: string;
  firebase_uid: string;
  payload_json: string;
  status: "pending" | "sent" | "rejected";
  retry_count: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\u0111/g, "d");
}

function mapActivePackRow(row: ActivePackRow): ActivePackRecord {
  return {
    firebaseUid: row.firebase_uid,
    packId: row.pack_id,
    activeRevision: row.active_revision,
    packDirUri: row.pack_dir_uri,
    modelVersion: row.model_version,
    modelUri: row.model_uri,
    labelsUri: row.labels_uri,
    manifest: contracts.packManifest.parse(JSON.parse(row.manifest_json)),
    activatedAt: row.activated_at,
  };
}

function mapProgressRow(row: ProgressRow): StoredLessonProgress {
  return {
    firebaseUid: row.firebase_uid,
    lessonId: row.lesson_id,
    locked_revision: row.locked_revision,
    current_position: row.current_position,
    status: row.status,
    updatedAt: row.updated_at,
    dirty: row.dirty === 1,
  };
}

function mapOutboxRow(row: OutboxRow): OutboxAttemptRecord {
  return {
    attemptId: row.attempt_id,
    firebaseUid: row.firebase_uid,
    payload: attemptSchema.parse(JSON.parse(row.payload_json)),
    status: row.status,
    retryCount: row.retry_count,
    lastError: row.last_error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class OfflineRepository {
  constructor(private readonly db: SqliteExecutor) {}

  async init(): Promise<void> {
    await this.db.execAsync(OFFLINE_SCHEMA_SQL);
  }

  async getActivePack(
    uid: string,
    packId: string,
  ): Promise<ActivePackRecord | null> {
    const row = await this.db.getFirstAsync<ActivePackRow>(
      `SELECT * FROM active_packs WHERE firebase_uid = ? AND pack_id = ?`,
      [uid, packId],
    );
    return row ? mapActivePackRow(row) : null;
  }

  async listActivePacks(uid: string): Promise<ActivePackRecord[]> {
    const rows = await this.db.getAllAsync<ActivePackRow>(
      `SELECT * FROM active_packs WHERE firebase_uid = ? ORDER BY activated_at DESC`,
      [uid],
    );
    return rows.map(mapActivePackRow);
  }

  async listAllCommittedPackPaths(): Promise<
    Array<{ packId: string; activeRevision: number }>
  > {
    const rows = await this.db.getAllAsync<{
      pack_id: string;
      active_revision: number;
    }>(`SELECT DISTINCT pack_id, active_revision FROM active_packs`);
    return rows.map((r) => ({
      packId: r.pack_id,
      activeRevision: r.active_revision,
    }));
  }

  async commitActivePack(input: {
    uid: string;
    packId: string;
    revision: number;
    packDirUri: string;
    modelVersion: string;
    modelUri: string | null;
    labelsUri: string | null;
    manifest: PackManifest;
    lessons?: readonly LessonDetail[];
    signs?: readonly CachedSignRecord[];
  }): Promise<void> {
    const now = new Date().toISOString();
    await this.db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync(
        `INSERT INTO active_packs (
          firebase_uid, pack_id, active_revision, pack_dir_uri,
          model_version, model_uri, labels_uri, manifest_json, activated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(firebase_uid, pack_id) DO UPDATE SET
          active_revision = excluded.active_revision,
          pack_dir_uri = excluded.pack_dir_uri,
          model_version = excluded.model_version,
          model_uri = excluded.model_uri,
          labels_uri = excluded.labels_uri,
          manifest_json = excluded.manifest_json,
          activated_at = excluded.activated_at`,
        [
          input.uid,
          input.packId,
          input.revision,
          input.packDirUri,
          input.modelVersion,
          input.modelUri,
          input.labelsUri,
          JSON.stringify(input.manifest),
          now,
        ],
      );

      for (const lesson of input.lessons ?? []) {
        await txn.runAsync(
          `INSERT INTO cached_lessons (
            firebase_uid, lesson_id, revision, pack_id, title, payload_json, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(firebase_uid, lesson_id, revision) DO UPDATE SET
            title = excluded.title,
            payload_json = excluded.payload_json,
            updated_at = excluded.updated_at`,
          [
            input.uid,
            lesson.lesson_id,
            lesson.revision,
            lesson.pack_id,
            lesson.title,
            JSON.stringify(lesson),
            now,
          ],
        );
      }

      for (const item of input.signs ?? []) {
        await txn.runAsync(
          `INSERT INTO cached_signs (
            firebase_uid, sign_id, content_revision, gloss, meaning_vi, topic,
            payload_json, local_video_uri, local_poster_uri
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(firebase_uid, sign_id) DO UPDATE SET
            content_revision = excluded.content_revision,
            gloss = excluded.gloss,
            meaning_vi = excluded.meaning_vi,
            topic = excluded.topic,
            payload_json = excluded.payload_json,
            local_video_uri = excluded.local_video_uri,
            local_poster_uri = excluded.local_poster_uri`,
          [
            input.uid,
            item.sign.id,
            item.sign.content_revision,
            item.sign.gloss,
            item.sign.meaning_vi,
            item.sign.topic,
            JSON.stringify(item.sign),
            item.localVideoUri,
            item.localPosterUri,
          ],
        );
      }
    });
  }

  async listLessons(uid: string): Promise<LessonDetail[]> {
    const rows = await this.db.getAllAsync<{ payload_json: string }>(
      `SELECT payload_json FROM cached_lessons WHERE firebase_uid = ? ORDER BY updated_at DESC`,
      [uid],
    );
    return rows.map((row) =>
      contracts.lessonDetail.parse(JSON.parse(row.payload_json)),
    );
  }

  async getLesson(
    uid: string,
    lessonId: string,
    revision?: number,
  ): Promise<LessonDetail | null> {
    const row =
      revision !== undefined
        ? await this.db.getFirstAsync<{ payload_json: string }>(
            `SELECT payload_json FROM cached_lessons WHERE firebase_uid = ? AND lesson_id = ? AND revision = ?`,
            [uid, lessonId, revision],
          )
        : await this.db.getFirstAsync<{ payload_json: string }>(
            `SELECT payload_json FROM cached_lessons WHERE firebase_uid = ? AND lesson_id = ? ORDER BY revision DESC LIMIT 1`,
            [uid, lessonId],
          );
    return row ? contracts.lessonDetail.parse(JSON.parse(row.payload_json)) : null;
  }

  async listSigns(
    uid: string,
    filters?: { query?: string; topic?: string },
  ): Promise<CachedSignRecord[]> {
    const rows = await this.db.getAllAsync<{
      payload_json: string;
      local_video_uri: string | null;
      local_poster_uri: string | null;
    }>(
      `SELECT payload_json, local_video_uri, local_poster_uri FROM cached_signs WHERE firebase_uid = ? ORDER BY gloss ASC`,
      [uid],
    );
    const normalizedQuery = filters?.query ? normalizeText(filters.query) : "";
    const topicFilter = filters?.topic?.trim() ?? "";

    return rows
      .map((row) => ({
        sign: contracts.signDetail.parse(JSON.parse(row.payload_json)),
        localVideoUri: row.local_video_uri,
        localPosterUri: row.local_poster_uri,
      }))
      .filter(({ sign }) => {
        if (topicFilter && sign.topic !== topicFilter) return false;
        if (!normalizedQuery) return true;
        const haystack = normalizeText(
          [sign.gloss, sign.meaning_vi, ...(sign.synonyms ?? [])].join(" "),
        );
        return haystack.includes(normalizedQuery);
      });
  }

  async getSign(uid: string, signId: string): Promise<CachedSignRecord | null> {
    const row = await this.db.getFirstAsync<{
      payload_json: string;
      local_video_uri: string | null;
      local_poster_uri: string | null;
    }>(
      `SELECT payload_json, local_video_uri, local_poster_uri FROM cached_signs WHERE firebase_uid = ? AND sign_id = ?`,
      [uid, signId],
    );
    if (!row) return null;
    return {
      sign: contracts.signDetail.parse(JSON.parse(row.payload_json)),
      localVideoUri: row.local_video_uri,
      localPosterUri: row.local_poster_uri,
    };
  }

  private async upsertProgressTxn(
    txn: SqliteConnection,
    uid: string,
    lessonId: string,
    incoming: Progress,
    totalSteps: number,
    dirty: boolean,
    now: string,
  ): Promise<StoredLessonProgress> {
    const validated = progressSchema.parse(incoming);
    const existingRow = await txn.getFirstAsync<ProgressRow>(
      `SELECT * FROM lesson_progress WHERE firebase_uid = ? AND lesson_id = ?`,
      [uid, lessonId],
    );
    const current = existingRow
      ? {
          locked_revision: existingRow.locked_revision,
          current_position: existingRow.current_position,
          status: existingRow.status,
        }
      : null;

    const merged =
      current && current.locked_revision === validated.locked_revision
        ? mergeProgress(current, validated, totalSteps)
        : validated;

    await txn.runAsync(
      `INSERT INTO lesson_progress (
        firebase_uid, lesson_id, locked_revision, current_position, status, updated_at, dirty
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(firebase_uid, lesson_id) DO UPDATE SET
        locked_revision = excluded.locked_revision,
        current_position = excluded.current_position,
        status = excluded.status,
        updated_at = excluded.updated_at,
        dirty = excluded.dirty`,
      [
        uid,
        lessonId,
        merged.locked_revision,
        merged.current_position,
        merged.status,
        now,
        dirty ? 1 : 0,
      ],
    );

    return {
      firebaseUid: uid,
      lessonId,
      ...merged,
      updatedAt: now,
      dirty,
    };
  }

  /**
   * Atomically records an offline attempt in attempt_outbox and updates
   * lesson_progress within a single SQLite transaction.
   */
  async recordAttemptAndProgress(input: {
    uid: string;
    attempt: Attempt;
    progressUpdate?: {
      lessonId: string;
      progress: Progress;
      totalSteps: number;
    };
  }): Promise<void> {
    const validatedAttempt = attemptSchema.parse(input.attempt);
    const now = new Date().toISOString();

    await this.db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync(
        `INSERT INTO attempt_outbox (
          attempt_id, firebase_uid, payload_json, status, retry_count, last_error, created_at, updated_at
        ) VALUES (?, ?, ?, 'pending', 0, NULL, ?, ?)`,
        [
          validatedAttempt.attempt_id,
          input.uid,
          JSON.stringify(validatedAttempt),
          now,
          now,
        ],
      );

      if (input.progressUpdate) {
        await this.upsertProgressTxn(
          txn,
          input.uid,
          input.progressUpdate.lessonId,
          input.progressUpdate.progress,
          input.progressUpdate.totalSteps,
          true,
          now,
        );
      }
    });
  }

  async saveProgressOnly(
    uid: string,
    lessonId: string,
    progress: Progress,
    totalSteps: number,
  ): Promise<StoredLessonProgress> {
    const now = new Date().toISOString();
    return this.db.withExclusiveTransactionAsync((txn) =>
      this.upsertProgressTxn(txn, uid, lessonId, progress, totalSteps, true, now),
    );
  }

  async getProgress(
    uid: string,
    lessonId: string,
  ): Promise<StoredLessonProgress | null> {
    const row = await this.db.getFirstAsync<ProgressRow>(
      `SELECT * FROM lesson_progress WHERE firebase_uid = ? AND lesson_id = ?`,
      [uid, lessonId],
    );
    return row ? mapProgressRow(row) : null;
  }

  async listProgress(uid: string): Promise<StoredLessonProgress[]> {
    const rows = await this.db.getAllAsync<ProgressRow>(
      `SELECT * FROM lesson_progress WHERE firebase_uid = ? ORDER BY updated_at DESC`,
      [uid],
    );
    return rows.map(mapProgressRow);
  }

  async listDirtyProgress(uid: string): Promise<StoredLessonProgress[]> {
    const rows = await this.db.getAllAsync<ProgressRow>(
      `SELECT * FROM lesson_progress WHERE firebase_uid = ? AND dirty = 1 ORDER BY updated_at ASC`,
      [uid],
    );
    return rows.map(mapProgressRow);
  }

  async markProgressSynced(
    uid: string,
    lessonId: string,
    serverProgress: Progress,
  ): Promise<void> {
    const now = new Date().toISOString();
    await this.db.runAsync(
      `INSERT INTO lesson_progress (
        firebase_uid, lesson_id, locked_revision, current_position, status, updated_at, dirty
      ) VALUES (?, ?, ?, ?, ?, ?, 0)
      ON CONFLICT(firebase_uid, lesson_id) DO UPDATE SET
        locked_revision = excluded.locked_revision,
        current_position = excluded.current_position,
        status = excluded.status,
        updated_at = excluded.updated_at,
        dirty = 0`,
      [
        uid,
        lessonId,
        serverProgress.locked_revision,
        serverProgress.current_position,
        serverProgress.status,
        now,
      ],
    );
  }

  async listPendingAttempts(uid: string): Promise<OutboxAttemptRecord[]> {
    const rows = await this.db.getAllAsync<OutboxRow>(
      `SELECT * FROM attempt_outbox WHERE firebase_uid = ? AND status = 'pending' ORDER BY created_at ASC`,
      [uid],
    );
    return rows.map(mapOutboxRow);
  }

  async markAttemptSent(uid: string, attemptId: string): Promise<void> {
    await this.db.runAsync(
      `UPDATE attempt_outbox SET status = 'sent', last_error = NULL, updated_at = ? WHERE firebase_uid = ? AND attempt_id = ?`,
      [new Date().toISOString(), uid, attemptId],
    );
  }

  async markAttemptRejected(
    uid: string,
    attemptId: string,
    reason: string,
  ): Promise<void> {
    await this.db.runAsync(
      `UPDATE attempt_outbox SET status = 'rejected', last_error = ?, updated_at = ? WHERE firebase_uid = ? AND attempt_id = ?`,
      [reason, new Date().toISOString(), uid, attemptId],
    );
  }

  async incrementAttemptRetry(
    uid: string,
    attemptId: string,
    reason: string,
  ): Promise<void> {
    await this.db.runAsync(
      `UPDATE attempt_outbox SET retry_count = retry_count + 1, last_error = ?, updated_at = ? WHERE firebase_uid = ? AND attempt_id = ?`,
      [reason, new Date().toISOString(), uid, attemptId],
    );
  }

  async getOutboxStats(
    uid: string,
  ): Promise<{ pending: number; sent: number; rejected: number }> {
    const rows = await this.db.getAllAsync<{
      status: "pending" | "sent" | "rejected";
      cnt: number;
    }>(
      `SELECT status, COUNT(*) as cnt FROM attempt_outbox WHERE firebase_uid = ? GROUP BY status`,
      [uid],
    );
    const stats = { pending: 0, sent: 0, rejected: 0 };
    for (const row of rows) {
      stats[row.status] = Number(row.cnt);
    }
    return stats;
  }

  async saveConsentCache(
    uid: string,
    purpose: string,
    scopeKey: string,
    granted: boolean,
    termsVersion: string,
    dirty = false,
  ): Promise<void> {
    await this.db.runAsync(
      `INSERT INTO cached_consents (
        firebase_uid, purpose, scope_key, granted, terms_version, updated_at, dirty
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(firebase_uid, purpose, scope_key) DO UPDATE SET
        granted = excluded.granted,
        terms_version = excluded.terms_version,
        updated_at = excluded.updated_at,
        dirty = excluded.dirty`,
      [
        uid,
        purpose,
        scopeKey,
        granted ? 1 : 0,
        termsVersion,
        new Date().toISOString(),
        dirty ? 1 : 0,
      ],
    );
  }

  async listConsentsCache(uid: string): Promise<
    Array<{
      purpose: string;
      scopeKey: string;
      granted: boolean;
      termsVersion: string;
      dirty: boolean;
    }>
  > {
    const rows = await this.db.getAllAsync<{
      purpose: string;
      scope_key: string;
      granted: number;
      terms_version: string;
      dirty: number;
    }>(
      `SELECT purpose, scope_key, granted, terms_version, dirty FROM cached_consents WHERE firebase_uid = ?`,
      [uid],
    );
    return rows.map((row) => ({
      purpose: row.purpose,
      scopeKey: row.scope_key,
      granted: row.granted === 1,
      termsVersion: row.terms_version,
      dirty: row.dirty === 1,
    }));
  }
}

