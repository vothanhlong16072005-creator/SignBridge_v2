import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { CATALOG_EXTRA_SIGNS, CATALOG_LESSONS, CATALOG_REVIEWER_ID } from "../dist/prisma/catalog-data.js";
import { seedCatalog } from "../dist/prisma/seed-catalog.js";
import { resolveFfmpegBin } from "../dist/src/studio/video-stitcher.service.js";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

const v1VideoDir = path.resolve(process.cwd(), "../../../2SignBridgeApp/assets/extracted_videos");

test("Studio renders 1 seamless stitched MP4 via FFmpeg from Vietnamese sentence, caches by SHA-256 and streams Range 206",
  { skip: integrationSkip }, async t => {
    const mediaRoot = mkdtempSync(path.join(tmpdir(), "sb-render-media-"));
    const cacheRoot = mkdtempSync(path.join(tmpdir(), "sb-render-cache-"));
    const tempVideoDir = existsSync(v1VideoDir) ? null : mkdtempSync(path.join(tmpdir(), "sb-render-src-"));
    if (tempVideoDir) {
      const ffmpegBin = resolveFfmpegBin();
      mkdirSync(tempVideoDir, { recursive: true });
      for (const [name, color] of [["hello.mp4", "navy"], ["drink.mp4", "teal"], ["home.mp4", "maroon"]]) {
        execFileSync(ffmpegBin, [
          "-y", "-hide_banner", "-loglevel", "error",
          "-f", "lavfi", "-i", `color=c=${color}:s=320x240:d=1`,
          "-c:v", "libx264", "-pix_fmt", "yuv420p", path.join(tempVideoDir, name),
        ]);
      }
    }
    const videoDir = tempVideoDir ?? v1VideoDir;
    const prevMedia = process.env.MEDIA_OBJECT_ROOT;
    const prevCache = process.env.RENDER_CACHE_ROOT;
    process.env.MEDIA_OBJECT_ROOT = mediaRoot;
    process.env.RENDER_CACHE_ROOT = cacheRoot;
    t.after(() => {
      if (prevMedia === undefined) delete process.env.MEDIA_OBJECT_ROOT;
      else process.env.MEDIA_OBJECT_ROOT = prevMedia;
      if (prevCache === undefined) delete process.env.RENDER_CACHE_ROOT;
      else process.env.RENDER_CACHE_ROOT = prevCache;
      rmSync(mediaRoot, { recursive: true, force: true });
      rmSync(cacheRoot, { recursive: true, force: true });
      if (tempVideoDir) rmSync(tempVideoDir, { recursive: true, force: true });
    });

    const { database, account, request, onCleanup } = await integrationApp(t);
    const extraSignIds = CATALOG_EXTRA_SIGNS.map(s => s.id);
    const extraLessonIds = CATALOG_LESSONS.map(l => l.id);
    const extraPackIds = CATALOG_LESSONS.map(l => l.packId);
    onCleanup(async () => {
      await database.$transaction(async tx => {
        await tx.packLesson.deleteMany({ where: { pack_id: { in: extraPackIds } } });
        await tx.packRevision.deleteMany({ where: { pack_id: { in: extraPackIds } } });
        await tx.pack.deleteMany({ where: { id: { in: extraPackIds } } });
        await tx.lessonStep.deleteMany({ where: { lesson_id: { in: extraLessonIds } } });
        await tx.lessonRevision.deleteMany({ where: { lesson_id: { in: extraLessonIds } } });
        await tx.lesson.deleteMany({ where: { id: { in: extraLessonIds } } });
        await tx.signRevisionMedia.deleteMany({
          where: { OR: [{ sign_id: { in: extraSignIds } }, { asset: { object_key: { startsWith: "wlasl/" } } }] },
        });
        await tx.mediaAsset.deleteMany({
          where: { OR: [{ sign_id: { in: extraSignIds } }, { object_key: { startsWith: "wlasl/" } }] },
        });
        await tx.signAlias.deleteMany({ where: { sign_id: { in: extraSignIds } } });
        await tx.sign.updateMany({ where: { id: { in: extraSignIds } }, data: { published_revision: null } });
        await tx.signRevision.deleteMany({ where: { sign_id: { in: extraSignIds } } });
        await tx.sign.deleteMany({ where: { id: { in: extraSignIds } } });
        await tx.user.deleteMany({ where: { id: CATALOG_REVIEWER_ID } });
      });
    });

    await seedCatalog(database, { videoDir, mediaRoot });
    const learner = await account();

    assert.equal((await request("/studio/render-video", { method: "POST", body: { text: "xin chào" } })).status, 401);

    const rendered = await learner.sdk.renderStudioVideo({
      text: "xin chào uống nhà xyzunknown",
      locale: "vi",
      fallback_fingerspell: false,
      speed: 1,
    });
    assert.equal(rendered.cache_hit, false);
    assert.ok(rendered.duration_ms > 0);
    assert.deepEqual(rendered.gloss_tokens, ["HELLO", "DRINK", "HOME"]);
    assert.equal(rendered.segments.length, 3);
    assert.deepEqual(rendered.missing_tokens, ["xyzunknown"]);
    assert.match(rendered.video_url, /^\/api\/v1\/studio\/rendered\/[a-f0-9]{64}\.mp4$/);

    // 2nd identical render hits deterministic disk cache cleanly
    const cached = await learner.sdk.renderStudioVideo({
      text: "xin chào uống nhà xyzunknown",
      locale: "vi",
      fallback_fingerspell: false,
      speed: 1,
    });
    assert.equal(cached.cache_hit, true);
    assert.equal(cached.video_url, rendered.video_url);

    // Stream stitched MP4 via HTTP Range 206 and verify valid ISO-BMFF MP4 header
    const filePart = rendered.video_url.replace("/api/v1", "");
    const partial = await request(filePart, { headers: { range: "bytes=0-1023" } });
    assert.equal(partial.status, 206);
    const bytes = Buffer.from(await partial.arrayBuffer());
    assert.equal(bytes.length, 1024);
    assert.equal(bytes.subarray(4, 8).toString("ascii"), "ftyp");

    assert.equal((await request("/studio/rendered/not-a-valid-sha.mp4")).status, 404);
  });

