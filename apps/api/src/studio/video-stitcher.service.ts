import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import ffmpegStatic from "ffmpeg-static";
import { Injectable } from "@nestjs/common";
import { Database } from "../auth/database.js";
import { readConfig } from "../config.js";
import { ApiError } from "../http/api-error.js";
import { openArtifact } from "../packs/artifact-file.js";
import { publicMedia, publicSign } from "../signs/published-content.js";
import { planAslGlossSequence, type PlannedGlossToken } from "./gloss-planner.js";

const execFileAsync = promisify(execFile);
const MAX_CLIPS_PER_RENDER = 20;
const FFMPEG_TIMEOUT_MS = 20_000;
const XFADE_SEC = 0.2;

interface ClipSource {
  plan: PlannedGlossToken;
  assetId: string;
  sha256: string;
  filePath: string;
  durationSec: number;
}

export function resolveFfmpegBin(customBin?: string): string {
  if (customBin && existsSync(customBin)) return customBin;
  const bundled = typeof ffmpegStatic === "string" ? ffmpegStatic : "";
  if (bundled && existsSync(bundled)) return bundled;
  return "ffmpeg";
}

async function probeDurationSeconds(ffmpegBin: string, filePath: string): Promise<number> {
  try {
    await execFileAsync(ffmpegBin, ["-hide_banner", "-i", filePath], { timeout: 5000 });
  } catch (err) {
    const stderr = err && typeof err === "object" && "stderr" in err ? String(err.stderr ?? "") : "";
    const match = /Duration:\s*(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(stderr);
    if (match) {
      const hours = Number(match[1]);
      const mins = Number(match[2]);
      const secs = Number(match[3]);
      const total = hours * 3600 + mins * 60 + secs;
      if (Number.isFinite(total) && total > 0) return total;
    }
  }
  return 1.2;
}

@Injectable()
export class VideoStitcherService {
  constructor(private readonly database: Database) {}

  private cacheRoot(): string {
    const cfg = readConfig();
    return path.resolve(process.cwd(), cfg.RENDER_CACHE_ROOT || "storage/rendered");
  }

  private mediaRoot(): string {
    const cfg = readConfig();
    return path.resolve(process.cwd(), cfg.MEDIA_OBJECT_ROOT || "storage/media");
  }

  async renderFromText(params: {
    text: string;
    locale: "vi" | "en";
    fallback_fingerspell: boolean;
    speed: 0.5 | 0.75 | 1;
  }) {
    const cfg = readConfig();
    const mediaRoot = this.mediaRoot();
    const cacheRoot = this.cacheRoot();
    mkdirSync(cacheRoot, { recursive: true });

    const signs = await this.database.sign.findMany({
      where: publicSign,
      select: {
        id: true,
        gloss: true,
        meaning_vi: true,
        aliases: { select: { normalized_alias: true } },
        published: { select: { media: publicMedia } },
      },
    });

    const assetBySignId = new Map<string, { id: string; object_key: string; sha256: string }>();
    const catalog = signs.flatMap(sign => {
      if (!sign.published) return [];
      const video = sign.published.media.find(m => m.kind === "video" && m.is_primary) ??
        sign.published.media.find(m => m.kind === "video");
      let hasVideo = false;
      if (video && existsSync(path.resolve(mediaRoot, video.asset.object_key))) {
        assetBySignId.set(sign.id, {
          id: video.asset.id,
          object_key: video.asset.object_key,
          sha256: video.asset.sha256,
        });
        hasVideo = true;
      }
      return [{
        id: sign.id,
        gloss: sign.gloss,
        meaning_vi: sign.meaning_vi,
        aliases: sign.aliases.map(a => a.normalized_alias),
        hasVideo,
      }];
    });

    const plan = planAslGlossSequence(params.text, catalog, params.fallback_fingerspell);
    if (plan.ordered.length === 0) {
      throw new ApiError(422, "NO_RENDERABLE_SIGNS", "No words in the sentence have an approved video clip");
    }
    if (plan.ordered.length > MAX_CLIPS_PER_RENDER) {
      throw new ApiError(422, "TOO_MANY_CLIPS", `Sentence exceeds maximum of ${MAX_CLIPS_PER_RENDER} sign clips`);
    }

    const ffmpegBin = resolveFfmpegBin(cfg.FFMPEG_BIN);
    const clips: ClipSource[] = [];
    for (const item of plan.ordered) {
      const asset = item.signId ? assetBySignId.get(item.signId) : undefined;
      if (!asset) continue;
      const { file } = await openArtifact(mediaRoot, asset.object_key);
      await file.close();
      const filePath = path.resolve(mediaRoot, asset.object_key);
      const rawSec = await probeDurationSeconds(ffmpegBin, filePath);
      clips.push({
        plan: item,
        assetId: asset.id,
        sha256: asset.sha256,
        filePath,
        durationSec: Math.max(0.4, rawSec / params.speed),
      });
    }

    if (clips.length === 0) {
      throw new ApiError(422, "NO_RENDERABLE_SIGNS", "No approved video clips available");
    }

    const canXfade = clips.length >= 2 && clips.every(c => c.durationSec >= 0.6);
    const cacheHash = createHash("sha256")
      .update(JSON.stringify({
        clips: clips.map(c => [c.assetId, c.sha256]),
        speed: params.speed,
        canXfade,
      }))
      .digest("hex");

    const segments: {
      token: string;
      gloss: string;
      meaning_vi: string;
      sign_id?: string;
      is_fingerspelled: boolean;
      start_ms: number;
      end_ms: number;
    }[] = [];
    let cursorSec = 0;
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i]!;
      const startMs = Math.round(cursorSec * 1000);
      const effectiveSec = i < clips.length - 1 && canXfade ? clip.durationSec - XFADE_SEC : clip.durationSec;
      cursorSec += effectiveSec;
      const endMs = Math.round((startMs / 1000 + clip.durationSec) * 1000);
      segments.push({
        token: clip.plan.sourceToken,
        gloss: clip.plan.gloss,
        meaning_vi: clip.plan.meaningVi,
        ...(clip.plan.signId ? { sign_id: clip.plan.signId } : {}),
        is_fingerspelled: clip.plan.isFingerspelled,
        start_ms: startMs,
        end_ms: endMs,
      });
    }
    const durationMs = Math.max(100, Math.round(cursorSec * 1000));

    const outPath = path.join(cacheRoot, `${cacheHash}.mp4`);
    let cacheHit = false;
    if (existsSync(outPath) && statSync(outPath).size > 0) {
      cacheHit = true;
    } else {
      await this.runFfmpegStitch(ffmpegBin, clips, params.speed, canXfade, outPath);
    }

    return {
      request_id: randomUUID(),
      video_url: `/api/v1/studio/rendered/${cacheHash}.mp4`,
      duration_ms: durationMs,
      gloss_tokens: clips.map(c => c.plan.gloss),
      segments,
      missing_tokens: plan.missingTokens,
      cache_hit: cacheHit,
    };
  }

  private async runFfmpegStitch(
    ffmpegBin: string,
    clips: readonly ClipSource[],
    speed: number,
    useXfade: boolean,
    outPath: string,
  ): Promise<void> {
    const args: string[] = ["-y", "-hide_banner", "-loglevel", "error"];
    for (const clip of clips) {
      args.push("-i", clip.filePath);
    }

    const ptsFactor = (1 / speed).toFixed(4);
    const normFilters: string[] = [];
    for (let i = 0; i < clips.length; i++) {
      normFilters.push(
        `[${i}:v]scale=720:480:force_original_aspect_ratio=decrease,pad=720:480:(ow-iw)/2:(oh-ih)/2:color=0x14201f,fps=24,format=yuv420p,setpts=${ptsFactor}*(PTS-STARTPTS)[v${i}]`,
      );
    }

    let filterComplex: string;
    if (clips.length === 1) {
      filterComplex = `${normFilters[0]!.replace(/\[v0\]$/, "[vout]")}`;
    } else if (useXfade) {
      const chain: string[] = [...normFilters];
      let prevLabel = "v0";
      let offset = clips[0]!.durationSec - XFADE_SEC;
      for (let i = 1; i < clips.length; i++) {
        const outLabel = i === clips.length - 1 ? "vout" : `vx${i}`;
        chain.push(
          `[${prevLabel}][v${i}]xfade=transition=fade:duration=${XFADE_SEC.toFixed(2)}:offset=${offset.toFixed(3)}[${outLabel}]`,
        );
        prevLabel = outLabel;
        offset += clips[i]!.durationSec - XFADE_SEC;
      }
      filterComplex = chain.join(";");
    } else {
      const concatInputs = clips.map((_, i) => `[v${i}]`).join("");
      filterComplex = `${normFilters.join(";")};${concatInputs}concat=n=${clips.length}:v=1:a=0[vout]`;
    }

    const tmpPath = `${outPath}.${randomUUID()}.tmp.mp4`;
    args.push(
      "-filter_complex", filterComplex,
      "-map", "[vout]",
      "-an",
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "23",
      "-movflags", "+faststart",
      tmpPath,
    );

    try {
      await execFileAsync(ffmpegBin, args, { timeout: FFMPEG_TIMEOUT_MS });
      renameSync(tmpPath, outPath);
    } catch {
      throw new ApiError(503, "RENDER_UNAVAILABLE", "Unable to stitch sign video right now");
    }
  }

  async openRenderedVideo(hashWithExt: string) {
    const match = /^([a-f0-9]{64})\.mp4$/i.exec(hashWithExt);
    if (!match) {
      throw new ApiError(404, "NOT_FOUND", "Rendered video unavailable");
    }
    const key = `${match[1]!.toLowerCase()}.mp4`;
    return openArtifact(this.cacheRoot(), key);
  }
}

