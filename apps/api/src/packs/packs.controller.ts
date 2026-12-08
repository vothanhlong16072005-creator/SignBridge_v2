import { Controller, Get, Header, Param, Query, Res, StreamableFile } from "@nestjs/common";
import type { Response } from "express";
import { z } from "zod";
import { pageQuery, revision, uuid } from "../http/pagination.js";
import { ZodPipe } from "../http/zod.pipe.js";
import { contentDigest, sha256 } from "./artifact-file.js";
import { bundleFile, versionSegment } from "./model-bundle.js";
import { PacksService } from "./packs.service.js";

const manifestQuery = z.strictObject({ revision: revision.optional() });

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
  async manifest(@Param("id", new ZodPipe(uuid)) id: string, @Query(new ZodPipe(manifestQuery)) query: z.infer<typeof manifestQuery>,
    @Res({ passthrough: true }) res: Response) {
    const data = Buffer.from(JSON.stringify(await this.packs.manifest(id, query.revision)));
    res.setHeader("Content-Digest", contentDigest(sha256(data)));
    return new StreamableFile(data, { type: "application/json" });
  }

  @Get(":id/revisions/:revision/assets/:asset")
  @Header("Cache-Control", "no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async media(@Param("id", new ZodPipe(uuid)) id: string, @Param("revision", new ZodPipe(revision)) version: number,
    @Param("asset", new ZodPipe(uuid)) asset: string, @Res({ passthrough: true }) res: Response) {
    const download = await this.packs.readMedia(id, version, asset);
    res.setHeader("Content-Digest", contentDigest(download.sha256));
    return new StreamableFile(download.file, { type: download.type, length: download.bytes });
  }

  @Get(":id/models/:version/:file")
  @Header("X-Content-Type-Options", "nosniff")
  async model(
    @Param("id", new ZodPipe(uuid)) id: string,
    @Param("version", new ZodPipe(versionSegment)) version: string,
    @Param("file", new ZodPipe(bundleFile)) file: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const data = await this.packs.readModelFile(id, version, file);
    res.setHeader("Content-Digest", contentDigest(sha256(data)));
    return new StreamableFile(data, { type: file.endsWith(".json") ? "application/json" : "application/octet-stream" });
  }
}
