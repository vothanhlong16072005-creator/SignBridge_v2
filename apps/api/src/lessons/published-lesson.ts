import type { Prisma } from "../../prisma/generated/client.js";
import { notFound, publicSign } from "../signs/published-content.js";

export function publicLessonsAt(now = new Date()): Prisma.LessonRevisionWhereInput {
  return {
    published_at: { lte: now },
    pack: { is: { pack: { published_at: { lte: now } } } },
    steps: { some: {}, none: { sign: { NOT: publicSign } } },
  };
}

export function lessonSummary(row: {
  lesson_id: string; title: string; revision: number; pack: { pack_id: string } | null;
}) {
  if (!row.pack) return notFound();
  return { lesson_id: row.lesson_id, title: row.title, revision: row.revision, pack_id: row.pack.pack_id };
}
