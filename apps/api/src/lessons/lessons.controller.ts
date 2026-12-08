import { Controller, Get, Header, Param, Query } from "@nestjs/common";
import { z } from "zod";
import { Database } from "../auth/database.js";
import { pageOf, pageQuery, readCursor, revision, uuid } from "../http/pagination.js";
import { ZodPipe } from "../http/zod.pipe.js";
import { notFound, publicMedia, toMedia } from "../signs/published-content.js";
import { lessonSummary, publicLessonsAt } from "./published-lesson.js";

const detailQuery = z.strictObject({ revision: revision.optional() });
const namespace = "lessons-v1";

@Controller("lessons")
export class LessonsController {
  constructor(private readonly database: Database) {}

  @Get()
  async list(@Query(new ZodPipe(pageQuery)) { limit, cursor }: z.infer<typeof pageQuery>) {
    const after = readCursor(cursor, namespace, uuid);
    const available = publicLessonsAt();
    const rows = await this.database.lesson.findMany({
      where: { id: after ? { gt: after } : undefined, revisions: { some: available } },
      orderBy: { id: "asc" }, take: limit + 1,
      include: { revisions: { where: available, orderBy: { revision: "desc" }, take: 1, include: { pack: true } } },
    });
    return pageOf(rows, limit, namespace, row => lessonSummary(row.revisions[0]), row => row.id);
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  async detail(@Param("id", new ZodPipe(uuid)) id: string, @Query(new ZodPipe(detailQuery)) query: z.infer<typeof detailQuery>) {
    const item = await this.database.lessonRevision.findFirst({
      where: { lesson_id: id, revision: query.revision, ...publicLessonsAt() },
      orderBy: { revision: "desc" },
      include: {
        pack: true,
        steps: { orderBy: { position: "asc" }, include: { sign: { select: { published: { include: { media: publicMedia } } } } } },
      },
    });
    if (!item) return notFound();
    return {
      ...lessonSummary(item), minimum_model_version: item.minimum_model_version,
      steps: item.steps.map(({ position, sign_id, kind, sign }) => ({
        position, sign_id, kind, media: (sign.published?.media ?? []).map(toMedia),
      })),
    };
  }
}
