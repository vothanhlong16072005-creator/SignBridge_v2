import { Injectable } from "@nestjs/common";
import { mergeProgress, skillSchema } from "@signbridge/shared-domain";
import type { Progress } from "@signbridge/shared-domain";
import { z } from "zod";
import type { Prisma, UserLessonProgress } from "../../prisma/generated/client.js";
import { Database } from "../auth/database.js";
import type { UserId } from "../auth/identity.js";
import { ApiError } from "../http/api-error.js";
import { pageOf, readCursor, uuid } from "../http/pagination.js";
import type { pageQuery } from "../http/pagination.js";
import { lessonSummary, publicLessonsAt } from "../lessons/published-lesson.js";
import { notFound, publicSign, publicSignSelection, signSummary } from "../signs/published-content.js";

type PageQuery = z.infer<typeof pageQuery>;
const dateId = z.tuple([z.iso.datetime(), uuid]);
const reviewKey = z.tuple([z.iso.datetime(), uuid, skillSchema]);

function progressDto({ lesson_id, locked_revision, current_position, status, updated_at }: UserLessonProgress) {
  return { lesson_id, locked_revision, current_position, status, updated_at: updated_at.toISOString() };
}

@Injectable()
export class MeService {
  constructor(private readonly database: Database) {}

  async reviews(userId: UserId, { cursor, limit }: PageQuery) {
    const namespace = "reviews-v1";
    const after = readCursor(cursor, namespace, reviewKey);
    const dueAt = after && new Date(after[0]);
    const rows = await this.database.reviewState.findMany({
      where: {
        user_id: userId, sign: publicSign, due_at: { lte: new Date() },
        OR: after ? [
          { due_at: { gt: dueAt } },
          { due_at: dueAt, sign_id: { gt: after[1] } },
          ...(after[2] === "receptive" ? [{ due_at: dueAt, sign_id: after[1], skill: "expressive" } as const] : []),
        ] : undefined,
      },
      orderBy: [{ due_at: "asc" }, { sign_id: "asc" }, { skill: "asc" }],
      take: limit + 1,
      select: { sign_id: true, skill: true, due_at: true },
    });
    return pageOf(rows, limit, namespace, row => ({ ...row, due_at: row.due_at.toISOString() }),
      row => [row.due_at.toISOString(), row.sign_id, row.skill]);
  }

  async progress(userId: UserId, { cursor, limit, status }: PageQuery & Pick<Prisma.UserLessonProgressWhereInput, "status">) {
    const namespace = "progress-v1";
    const after = readCursor(cursor, namespace, dateId);
    const rows = await this.database.userLessonProgress.findMany({
      where: {
        user_id: userId, status, revision: publicLessonsAt(),
        OR: after ? [
          { updated_at: { lt: new Date(after[0]) } },
          { updated_at: new Date(after[0]), lesson_id: { gt: after[1] } },
        ] : undefined,
      },
      orderBy: [{ updated_at: "desc" }, { lesson_id: "asc" }], take: limit + 1,
    });
    return pageOf(rows, limit, namespace, progressDto, row => [row.updated_at.toISOString(), row.lesson_id]);
  }

  saveProgress(userId: UserId, lessonId: string, incoming: Progress) {
    return this.database.withUserLock(userId, async tx => {
      const key = { user_id: userId, lesson_id: lessonId };
      const where = { user_id_lesson_id: key };
      const current = await tx.userLessonProgress.findUnique({ where });
      if (current && current.locked_revision !== incoming.locked_revision) {
        throw new ApiError(409, "REVISION_CONFLICT", "The lesson is locked to another revision", { state: progressDto(current) });
      }
      const revision = await tx.lessonRevision.findFirst({
        where: { lesson_id: lessonId, revision: incoming.locked_revision, ...publicLessonsAt() },
        select: { _count: { select: { steps: true } } },
      });
      if (!revision) return notFound();
      let merged: Progress;
      try {
        merged = mergeProgress(current, incoming, revision._count.steps);
      } catch {
        throw new ApiError(422, "INVALID_PROGRESS", "The position does not match the lesson and status");
      }
      if (current && merged === current) return { status: 200, value: progressDto(current) };
      const result = await tx.userLessonProgress.upsert({ where, create: { ...key, ...merged }, update: merged });
      return { status: current ? 200 : 201, value: progressDto(result) };
    });
  }

  async savedSigns(userId: UserId, { cursor, limit }: PageQuery) {
    const namespace = "saved-signs-v1";
    const after = readCursor(cursor, namespace, dateId);
    const rows = await this.database.userSavedSign.findMany({
      where: {
        user_id: userId, sign: publicSign,
        OR: after ? [
          { saved_at: { lt: new Date(after[0]) } },
          { saved_at: new Date(after[0]), sign_id: { gt: after[1] } },
        ] : undefined,
      },
      orderBy: [{ saved_at: "desc" }, { sign_id: "asc" }],
      take: limit + 1, include: { sign: { select: publicSignSelection } },
    });
    return pageOf(rows, limit, namespace, row => signSummary(row.sign), row => [row.saved_at.toISOString(), row.sign_id]);
  }

  async saveSign(userId: UserId, signId: string): Promise<void> {
    await this.database.withUserLock(userId, async tx => {
      if (!await tx.sign.findFirst({ where: { id: signId, ...publicSign }, select: { id: true } })) return notFound();
      const key = { user_id: userId, sign_id: signId };
      await tx.userSavedSign.upsert({ where: { user_id_sign_id: key }, create: key, update: {} });
    });
  }

  async unsaveSign(userId: UserId, signId: string): Promise<void> {
    await this.database.withUserLock(userId, async tx => {
      await tx.userSavedSign.deleteMany({ where: { user_id: userId, sign_id: signId } });
    });
  }

  async savedLessons(userId: UserId, { cursor, limit }: PageQuery) {
    const namespace = "saved-lessons-v1";
    const after = readCursor(cursor, namespace, dateId);
    const available = publicLessonsAt();
    const rows = await this.database.userSavedLesson.findMany({
      where: {
        user_id: userId,
        lesson: { revisions: { some: available } },
        OR: after ? [
          { saved_at: { lt: new Date(after[0]) } },
          { saved_at: new Date(after[0]), lesson_id: { gt: after[1] } },
        ] : undefined,
      },
      orderBy: [{ saved_at: "desc" }, { lesson_id: "asc" }],
      take: limit + 1,
      include: {
        lesson: {
          include: {
            revisions: { where: available, orderBy: { revision: "desc" }, take: 1, include: { pack: true } },
          },
        },
      },
    });
    return pageOf(rows, limit, namespace, row => lessonSummary(row.lesson.revisions[0]), row => [row.saved_at.toISOString(), row.lesson_id]);
  }

  async saveLesson(userId: UserId, lessonId: string): Promise<void> {
    await this.database.withUserLock(userId, async tx => {
      const available = await tx.lessonRevision.findFirst({
        where: { lesson_id: lessonId, ...publicLessonsAt() },
        select: { lesson_id: true },
      });
      if (!available) return notFound();
      const key = { user_id: userId, lesson_id: lessonId };
      await tx.userSavedLesson.upsert({ where: { user_id_lesson_id: key }, create: key, update: {} });
    });
  }

  async unsaveLesson(userId: UserId, lessonId: string): Promise<void> {
    await this.database.withUserLock(userId, async tx => {
      await tx.userSavedLesson.deleteMany({ where: { user_id: userId, lesson_id: lessonId } });
    });
  }

  async analytics(userId: UserId) {
    const [attempts, xpEvents] = await Promise.all([
      this.database.attempt.findMany({
        where: { user_id: userId },
        orderBy: { occurred_at: "asc" },
        select: {
          attempt_id: true,
          outcome: true,
          occurred_at: true,
          sign: { select: { published: { select: { topic: true } } } },
        },
      }),
      this.database.xpEvent.findMany({
        where: { user_id: userId },
        select: { attempt_id: true, delta: true },
      }),
    ]);

    const xpByAttempt = new Map<string, number>();
    let totalXp = 0;
    for (const ev of xpEvents) {
      totalXp += ev.delta;
      xpByAttempt.set(ev.attempt_id, (xpByAttempt.get(ev.attempt_id) ?? 0) + ev.delta);
    }

    let matchedAttempts = 0;
    const dailyMap = new Map<string, { xp: number; attempts: number }>();
    const topicMap = new Map<string, { total: number; matched: number }>();

    for (const row of attempts) {
      if (row.outcome === "matched") matchedAttempts += 1;
      const day = row.occurred_at.toISOString().slice(0, 10);
      const dayBucket = dailyMap.get(day) ?? { xp: 0, attempts: 0 };
      dayBucket.attempts += 1;
      dayBucket.xp += xpByAttempt.get(row.attempt_id) ?? 0;
      dailyMap.set(day, dayBucket);

      const topic = row.sign.published?.topic ?? "general";
      const topicBucket = topicMap.get(topic) ?? { total: 0, matched: 0 };
      topicBucket.total += 1;
      if (row.outcome === "matched") topicBucket.matched += 1;
      topicMap.set(topic, topicBucket);
    }

    const dailyXp = [...dailyMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, stats]) => ({ date, xp: stats.xp, attempts: stats.attempts }));

    const dayNumbers = dailyXp.map(entry => Math.floor(Date.parse(entry.date + "T00:00:00Z") / 86_400_000));
    let longestStreak = 0;
    let run = 0;
    for (let i = 0; i < dayNumbers.length; i += 1) {
      if (i > 0 && dayNumbers[i] === (dayNumbers[i - 1] ?? -2) + 1) {
        run += 1;
      } else {
        run = 1;
      }
      if (run > longestStreak) longestStreak = run;
    }

    const todayNumber = Math.floor(Date.now() / 86_400_000);
    let currentStreak = 0;
    if (dayNumbers.length > 0 && (dayNumbers[dayNumbers.length - 1] ?? -2) >= todayNumber - 1) {
      currentStreak = 1;
      for (let i = dayNumbers.length - 2; i >= 0; i -= 1) {
        if ((dayNumbers[i + 1] ?? -2) - (dayNumbers[i] ?? -2) === 1) {
          currentStreak += 1;
        } else {
          break;
        }
      }
    }

    const totalAttempts = attempts.length;
    const accuracyPercent = totalAttempts > 0 ? Math.round((matchedAttempts / totalAttempts) * 1000) / 10 : 0;
    const topicMastery = [...topicMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([topic, stats]) => ({
        topic,
        attempts: stats.total,
        accuracy_percent: stats.total > 0 ? Math.round((stats.matched / stats.total) * 1000) / 10 : 0,
      }));

    return {
      current_streak_days: currentStreak,
      longest_streak_days: longestStreak,
      total_xp: totalXp,
      total_attempts: totalAttempts,
      matched_attempts: matchedAttempts,
      accuracy_percent: accuracyPercent,
      daily_xp: dailyXp,
      topic_mastery: topicMastery,
    };
  }
}
