import { Controller, Get, Header, Param, Query } from "@nestjs/common";
import { z } from "zod";
import { normalizeSearch } from "../../prisma/search-text.js";
import { Database } from "../auth/database.js";
import { pageOf, pageQuery, readCursor, uuid } from "../http/pagination.js";
import { ZodPipe } from "../http/zod.pipe.js";
import { notFound, publicSign, publicSignSelection, signDetail, signSummary } from "./published-content.js";

const signQuery = pageQuery.extend({ q: z.string().max(180).optional(), topic: z.string().trim().min(1).max(100).optional() });
const namespace = "signs-v1";

@Controller("signs")
export class SignsController {
  constructor(private readonly database: Database) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async list(@Query(new ZodPipe(signQuery)) query: z.infer<typeof signQuery>) {
    const { limit, cursor, topic } = query;
    const after = readCursor(cursor, namespace, uuid);
    const q = normalizeSearch(query.q ?? "").replace(/[\\%_]/g, "\\$&");
    const rows = await this.database.sign.findMany({
      where: {
        ...publicSign,
        id: after ? { gt: after } : undefined,
        published: { is: { status: "published", topic } },
        OR: q ? [
          { published: { is: { normalized_search: { contains: q } } } },
          { aliases: { some: { normalized_alias: { contains: q } } } },
        ] : undefined,
      },
      orderBy: { id: "asc" }, take: limit + 1, select: publicSignSelection,
    });
    return pageOf(rows, limit, namespace, signSummary, row => row.id);
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  async detail(@Param("id", new ZodPipe(uuid)) id: string) {
    const sign = await this.database.sign.findFirst({ where: { id, ...publicSign }, select: publicSignSelection });
    return sign ? signDetail(sign) : notFound();
  }
}
