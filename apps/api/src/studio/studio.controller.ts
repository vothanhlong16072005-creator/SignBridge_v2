import { randomUUID } from "node:crypto";
import { Body, Controller, Get, Header, Headers, HttpCode, HttpStatus, Param, Post, Res, StreamableFile, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { contracts } from "@signbridge/api-sdk";
import { AuthGuard } from "../auth/auth.guard.js";
import { ApiError } from "../http/api-error.js";
import { parseByteRange } from "../media/media.controller.js";
import { AiClient } from "../reverse-search/ai-client.js";
import { VideoStitcherService } from "./video-stitcher.service.js";

const fallbackReasons = new Set(["timeout", "provider_unconfigured", "provider_unavailable"]);

@Controller("studio")
export class StudioController {
  constructor(
    private readonly ai: AiClient,
    private readonly stitcher: VideoStitcherService,
  ) {}

  @Post("compose")
  @UseGuards(AuthGuard)
  @HttpCode(200)
  async compose(@Body() body: unknown) {
    const input = contracts.studioComposeInput.safeParse(body);
    if (!input.success) throw new ApiError(422, "INVALID_TOKENS", "Invalid composition input");
    const { tokens } = input.data;
    const request_id = randomUUID();
    const fallback = { request_id, tokens, status: "fallback", sentence: null, fallback_reason: "provider_unavailable" };
    try {
      const reply = contracts.studioComposeResult.safeParse(await this.ai.post("/internal/studio/compose", input.data));
      if (!reply.success) return fallback;
      const { status, sentence, fallback_reason } = reply.data;
      if (status === "ok" && sentence?.trim() && sentence.length <= 4096 &&
        tokens.length === reply.data.tokens.length && tokens.every((token, i) => token === reply.data.tokens[i])) {
        return { request_id, tokens, status, sentence, fallback_reason: null };
      }
      if (status === "fallback" && fallback_reason && fallbackReasons.has(fallback_reason)) {
        return { ...fallback, fallback_reason };
      }
    } catch {
      // The editable token sequence survives an unreachable provider or an expired HTTP deadline.
    }
    return fallback;
  }

  @Post("render-video")
  @UseGuards(AuthGuard)
  @HttpCode(200)
  renderVideo(@Body() body: unknown) {
    const input = contracts.renderVideoInput.safeParse(body);
    if (!input.success) {
      throw new ApiError(422, "INVALID_STUDIO_INPUT", "Invalid text input for video render");
    }
    return this.stitcher.renderFromText(input.data);
  }

  @Get("rendered/:file")
  @Header("Accept-Ranges", "bytes")
  @Header("Cache-Control", "private, max-age=3600")
  @Header("X-Content-Type-Options", "nosniff")
  async streamRendered(
    @Param("file") fileParam: string,
    @Headers("range") rangeHeader: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { file, bytes } = await this.stitcher.openRenderedVideo(fileParam);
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
      return new StreamableFile(stream, { type: "video/mp4", length });
    }
    const stream = file.createReadStream();
    stream.once("close", () => { void file.close(); });
    return new StreamableFile(stream, { type: "video/mp4", length: bytes });
  }
}
