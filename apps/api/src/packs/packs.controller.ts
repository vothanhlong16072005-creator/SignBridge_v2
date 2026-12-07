import { Controller, Get, Header, Param, Query, StreamableFile } from "@nestjs/common";
import { z } from "zod";
import { pageQuery, revision, uuid } from "../http/pagination.js";
import { ZodPipe } from "../http/zod.pipe.js";
import { fixtureFile, PacksService } from "./packs.service.js";

const manifestQuery = z.strictObject({ revision: revision.optional() });
const versionSegment = z.string().regex(/^[a-zA-Z0-9._-]{1,128}$/);

@Controller("packs")
export class PacksController {
  constructor(private readonly packs: PacksService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@Query(new ZodPipe(pageQuery)) query: z.infer<typeof pageQuery>) {
    return this.packs.list(query);
  }

  @Get(":id/manifest")
  @Header("Cache-Control", "no-store")
  manifest(@Param("id", new ZodPipe(uuid)) id: string, @Query(new ZodPipe(manifestQuery)) query: z.infer<typeof manifestQuery>) {
    return this.packs.manifest(id, query.revision);
  }

  @Get(":id/models/:version/:file")
  async fixture(
    @Param("id", new ZodPipe(uuid)) id: string,
    @Param("version", new ZodPipe(versionSegment)) version: string,
    @Param("file", new ZodPipe(fixtureFile)) file: z.infer<typeof fixtureFile>,
  ) {
    const data = await this.packs.readFixture(id, version, file);
    return new StreamableFile(data, { type: "application/json" });
  }
}
