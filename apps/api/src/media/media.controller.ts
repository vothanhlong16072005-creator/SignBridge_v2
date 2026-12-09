import { extname } from "node:path";
import { Controller, Get, Header, Headers, HttpStatus, Param, Res, StreamableFile } from "@nestjs/common";
import type { Response } from "express";
import { Database } from "../auth/database.js";
import { readConfig } from "../config.js";
import { uuid } from "../http/pagination.js";
import { ZodPipe } from "../http/zod.pipe.js";
import { contentDigest, openArtifact } from "../packs/artifact-file.js";
import { notFound } from "../signs/published-content.js";

const mimeTypes = new Map(Object.entries({
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".avif": "image/avif",
}));

export function parseByteRange(header: string | undefined, size: number) {
  if (!header || !header.startsWith("bytes=") || size <= 0) return null;
  const spec = header.slice(6).split(",")[0]?.trim() ?? "";
  const match = /^(\d*)-(\d*)$/.exec(spec);
  if (!match) return "invalid" as const;
  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return "invalid" as const;

  let start: number;
  let end: number;
  if (!rawStart) {
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return "invalid" as const;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(rawStart);
    end = rawEnd ? Math.min(Number(rawEnd), size - 1) : size - 1;
  }
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= size) {
    return "invalid" as const;
  }
  return { start, end };
}

@Controller("media")
export class MediaController {
  constructor(private readonly database: Database) {}

  @Get(":id")
  @Header("Accept-Ranges", "bytes")
  @Header("Cache-Control", "private, max-age=300")
  @Header("X-Content-Type-Options", "nosniff")
  async stream(
    @Param("id", new ZodPipe(uuid)) id: string,
    @Headers("range") rangeHeader: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const root = readConfig().MEDIA_OBJECT_ROOT;
    if (!root) return notFound();

    const asset = await this.database.mediaAsset.findFirst({
      where: {
        id,
        revoked_at: null,
        reviewed_at: { not: null },
        reviewer: { not: null },
        rights_scope: { not: "" },
        sign: { status: "published" },
      },
      select: { object_key: true, sha256: true },
    });
    if (!asset) return notFound();

    const { file, bytes } = await openArtifact(root, asset.object_key);
    const type = mimeTypes.get(extname(asset.object_key).toLowerCase()) ?? "application/octet-stream";
    res.setHeader("Content-Digest", contentDigest(asset.sha256));

    const range = parseByteRange(rangeHeader, bytes);
    if (range === "invalid") {
      await file.close();
      res.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE);
      res.setHeader("Content-Range", `bytes */${bytes}`);
      return;
    }

    if (range) {
      const length = range.end - range.start + 1;
      res.status(HttpStatus.PARTIAL_CONTENT);
      res.setHeader("Content-Range", `bytes ${range.start}-${range.end}/${bytes}`);
      const stream = file.createReadStream({ start: range.start, end: range.end });
      stream.once("close", () => { void file.close(); });
      return new StreamableFile(stream, { type, length });
    }

    const stream = file.createReadStream();
    stream.once("close", () => { void file.close(); });
    return new StreamableFile(stream, { type, length: bytes });
  }
}

