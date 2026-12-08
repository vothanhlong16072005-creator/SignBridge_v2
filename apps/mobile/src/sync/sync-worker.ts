import { ApiError } from "@signbridge/api-sdk";
import type { SignBridgeMobileClient } from "@/lib/api/client";
import type { OfflineRepository } from "@/storage/offline-repository";

export interface SyncRunResult {
  status: "completed" | "offline" | "auth_required" | "account_switched";
  attemptsSent: number;
  attemptsRejected: number;
  attemptsRemaining: number;
  progressSynced: number;
}

export interface SyncWorkerOptions {
  repo: OfflineRepository;
  client: SignBridgeMobileClient;
  getActiveUid: () => string | null;
  isOnline: () => boolean;
  maxTransientRetries?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransientNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status === 429 || err.status === 503;
  }
  if (err instanceof Error) {
    return (
      err.name === "AbortError" ||
      err.name === "TimeoutError" ||
      /network|timeout|timed out|fetch|ECONN|ENET/i.test(err.message)
    );
  }
  return false;
}

/**
 * Outbox & progress sync worker strictly scoped to the currently logged-in uid:
 * - Preserves original attempt_id UUID v4 across retries.
 * - Handles 401 (stops and requires re-auth), 409 conflicts, 429/503/timeouts with exponential backoff.
 * - Immediately halts if active uid changes mid-sync so account A items never leak into account B's session.
 */
export class SyncWorker {
  private running = false;
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly options: SyncWorkerOptions) {
    this.maxRetries = options.maxTransientRetries ?? 2;
    this.baseDelayMs = options.baseDelayMs ?? 300;
    this.sleep = options.sleep ?? defaultSleep;
  }

  async syncNow(): Promise<SyncRunResult> {
    if (this.running) {
      const uid = this.options.getActiveUid();
      const pending = uid
        ? (await this.options.repo.listPendingAttempts(uid)).length
        : 0;
      return {
        status: "offline",
        attemptsSent: 0,
        attemptsRejected: 0,
        attemptsRemaining: pending,
        progressSynced: 0,
      };
    }

    const uid = this.options.getActiveUid();
    if (!uid || !this.options.isOnline()) {
      const pending = uid
        ? (await this.options.repo.listPendingAttempts(uid)).length
        : 0;
      return {
        status: !uid ? "auth_required" : "offline",
        attemptsSent: 0,
        attemptsRejected: 0,
        attemptsRemaining: pending,
        progressSynced: 0,
      };
    }

    this.running = true;
    let attemptsSent = 0;
    let attemptsRejected = 0;
    let progressSynced = 0;

    try {
      const pendingAttempts = await this.options.repo.listPendingAttempts(uid);

      for (const item of pendingAttempts) {
        if (this.options.getActiveUid() !== uid) {
          return {
            status: "account_switched",
            attemptsSent,
            attemptsRejected,
            attemptsRemaining: (
              await this.options.repo.listPendingAttempts(uid)
            ).length,
            progressSynced,
          };
        }
        if (!this.options.isOnline()) {
          return {
            status: "offline",
            attemptsSent,
            attemptsRejected,
            attemptsRemaining: (
              await this.options.repo.listPendingAttempts(uid)
            ).length,
            progressSynced,
          };
        }

        let delivered = false;
        for (let attemptIdx = 0; attemptIdx <= this.maxRetries; attemptIdx += 1) {
          if (this.options.getActiveUid() !== uid) {
            return {
              status: "account_switched",
              attemptsSent,
              attemptsRejected,
              attemptsRemaining: (
                await this.options.repo.listPendingAttempts(uid)
              ).length,
              progressSynced,
            };
          }

          try {
            // Preserve the exact attempt_id UUID v4 on every retry
            await this.options.client.attempt(item.payload);
            await this.options.repo.markAttemptSent(uid, item.attemptId);
            attemptsSent += 1;
            delivered = true;
            break;
          } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
              return {
                status: "auth_required",
                attemptsSent,
                attemptsRejected,
                attemptsRemaining: (
                  await this.options.repo.listPendingAttempts(uid)
                ).length,
                progressSynced,
              };
            }

            if (
              err instanceof ApiError &&
              (err.status === 409 || err.status === 422 || err.status === 404)
            ) {
              await this.options.repo.markAttemptRejected(
                uid,
                item.attemptId,
                err.code,
              );
              attemptsRejected += 1;
              delivered = true;
              break;
            }

            if (isTransientNetworkError(err)) {
              const reason =
                err instanceof Error ? err.message : "TRANSIENT_FAILURE";
              await this.options.repo.incrementAttemptRetry(
                uid,
                item.attemptId,
                reason,
              );
              if (attemptIdx < this.maxRetries) {
                await this.sleep(this.baseDelayMs * Math.pow(2, attemptIdx));
                continue;
              }
              break;
            }

            // Unknown non-transient error: keep pending with diagnostic code
            await this.options.repo.incrementAttemptRetry(
              uid,
              item.attemptId,
              "SYNC_ERROR",
            );
            break;
          }
        }

        if (!delivered && !this.options.isOnline()) {
          return {
            status: "offline",
            attemptsSent,
            attemptsRejected,
            attemptsRemaining: (
              await this.options.repo.listPendingAttempts(uid)
            ).length,
            progressSynced,
          };
        }
      }

      // Sync dirty lesson_progress rows for uid
      const dirtyProgress = await this.options.repo.listDirtyProgress(uid);
      for (const prog of dirtyProgress) {
        if (this.options.getActiveUid() !== uid) {
          return {
            status: "account_switched",
            attemptsSent,
            attemptsRejected,
            attemptsRemaining: (
              await this.options.repo.listPendingAttempts(uid)
            ).length,
            progressSynced,
          };
        }
        try {
          const saved = await this.options.client.saveProgress(prog.lessonId, {
            locked_revision: prog.locked_revision,
            current_position: prog.current_position,
            status: prog.status,
          });
          await this.options.repo.markProgressSynced(uid, prog.lessonId, saved);
          progressSynced += 1;
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            return {
              status: "auth_required",
              attemptsSent,
              attemptsRejected,
              attemptsRemaining: (
                await this.options.repo.listPendingAttempts(uid)
              ).length,
              progressSynced,
            };
          }
          if (err instanceof ApiError && err.status === 409) {
            const serverState =
              err.state ??
              (await this.options.client
                .progress()
                .then((res) =>
                  res.items.find((p) => p.lesson_id === prog.lessonId),
                )
                .catch(() => null));
            if (serverState) {
              await this.options.repo.markProgressSynced(
                uid,
                prog.lessonId,
                serverState,
              );
              progressSynced += 1;
            }
          }
        }
      }

      const remaining = (await this.options.repo.listPendingAttempts(uid)).length;
      return {
        status: "completed",
        attemptsSent,
        attemptsRejected,
        attemptsRemaining: remaining,
        progressSynced,
      };
    } finally {
      this.running = false;
    }
  }
}

