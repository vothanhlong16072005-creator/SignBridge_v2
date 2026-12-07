import { createHash } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { canonicalAttempt, replayAttempts } from "@signbridge/shared-domain";
import type { Attempt } from "@signbridge/shared-domain";
import type { Prisma } from "../../prisma/generated/client.js";
import { Database } from "../auth/database.js";
import type { UserId } from "../auth/identity.js";
import { ApiError } from "../http/api-error.js";
import { publicLessonsAt } from "../lessons/published-lesson.js";
import { notFound, publicSign } from "../signs/published-content.js";
import { replayReview } from "./replay-review.js";

const earliestEventTime = Date.UTC(2000, 0, 1);
const scoredOutcomes = ["matched", "incorrect"] as const;
const replayFields = {
  attempt_id: true, sign_id: true, lesson_id: true, lesson_revision: true,
  skill: true, outcome: true, occurred_at: true, assisted: true, model_version: true,
} satisfies Prisma.AttemptSelect;

async function checkReferences(tx: Prisma.TransactionClient, attempt: Attempt, now: Date) {
  if (attempt.lesson_id !== null && attempt.lesson_revision !== null) {
    const available = publicLessonsAt(now);
    const lesson = await tx.lessonRevision.findFirst({
      where: {
        ...available, lesson_id: attempt.lesson_id, revision: attempt.lesson_revision,
        steps: { ...available.steps, some: { sign_id: attempt.sign_id } },
      },
      select: { lesson_id: true },
    });
    if (!lesson) throw new ApiError(422, "INVALID_LESSON_CONTEXT", "The sign is unavailable in this lesson revision");
  } else if (!await tx.sign.findFirst({ where: { id: attempt.sign_id, ...publicSign }, select: { id: true } })) {
    return notFound();
  }
  if (attempt.model_version && !await tx.modelVersion.findFirst({
    where: { version: attempt.model_version, role: "practice" }, select: { version: true },
  })) {
    throw new ApiError(422, "INVALID_MODEL_VERSION", "The practice model is unavailable");
  }
}

@Injectable()
export class AttemptsService {
  constructor(private readonly database: Database) {}

  ingest(userId: UserId, attempt: Attempt) {
    const payload_hash = createHash("sha256").update(canonicalAttempt(attempt)).digest("hex");
    const key = { user_id: userId, attempt_id: attempt.attempt_id };
    return this.database.withUserLock(userId, async tx => {
      const existing = await tx.attempt.findUnique({
        where: { user_id_attempt_id: key }, select: { payload_hash: true, outcome: true },
      });
      if (existing) {
        if (existing.payload_hash !== payload_hash) {
          throw new ApiError(409, "ATTEMPT_CONFLICT", "This attempt ID has already been used for different data");
        }
        return { status: 200, value: { attempt_id: key.attempt_id, outcome: existing.outcome } };
      }

      const received_at = new Date();
      await checkReferences(tx, attempt, received_at);
      const occurred_at = new Date(Math.min(received_at.getTime(), Math.max(earliestEventTime, Date.parse(attempt.occurred_at))));
      await tx.attempt.create({ data: { ...attempt, ...key, payload_hash, occurred_at, received_at } });
      if (attempt.outcome === "matched" || attempt.outcome === "incorrect") {
        const reviewKey = { user_id: userId, sign_id: attempt.sign_id, skill: attempt.skill };
        const events = await tx.attempt.findMany({
          where: { ...reviewKey, outcome: { in: [...scoredOutcomes] }, attempt_id: { not: key.attempt_id } },
          select: replayFields,
        });
        const current = { ...attempt, occurred_at: occurred_at.toISOString() };
        const review = replayReview([current, ...events.map(event => ({ ...event, occurred_at: event.occurred_at.toISOString() }))]);
        const values = { ...review, due_at: new Date(review.due_at) };
        await tx.reviewState.upsert({
          where: { user_id_sign_id_skill: reviewKey },
          create: { ...reviewKey, ...values }, update: values,
        });
        await tx.xpEvent.create({ data: { ...key, reason: "practice", delta: replayAttempts([current]).xp } });
      }
      return { status: 201, value: { attempt_id: key.attempt_id, outcome: attempt.outcome } };
    });
  }
}
