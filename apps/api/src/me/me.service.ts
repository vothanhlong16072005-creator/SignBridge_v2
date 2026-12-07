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
import { publicLessonsAt } from "../lessons/published-lesson.js";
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
}
