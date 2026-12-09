import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { CATALOG_EXTRA_SIGNS, CATALOG_LESSONS, CATALOG_REVIEWER_ID } from "../dist/prisma/catalog-data.js";
import { seedCatalog } from "../dist/prisma/seed-catalog.js";
import { integrationApp, integrationSkip } from "./helpers/integration.mjs";

const v1VideoDir = path.resolve(process.cwd(), "../../../2SignBridgeApp/assets/extracted_videos");

test("catalog:seed imports 66 signs, 7 lessons and 51 v1 videos with Range 206 streaming and revocation",
  { skip: integrationSkip }, async t => {
    const mediaRoot = mkdtempSync(path.join(tmpdir(), "sb-media-"));
    const prevRoot = process.env.MEDIA_OBJECT_ROOT;
    process.env.MEDIA_OBJECT_ROOT = mediaRoot;
    t.after(() => {
      if (prevRoot === undefined) delete process.env.MEDIA_OBJECT_ROOT;
      else process.env.MEDIA_OBJECT_ROOT = prevRoot;
      rmSync(mediaRoot, { recursive: true, force: true });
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
          where: {
            OR: [
              { sign_id: { in: extraSignIds } },
              { asset: { object_key: { startsWith: "wlasl/" } } },
            ],
          },
        });
        await tx.mediaAsset.deleteMany({
          where: {
            OR: [
              { sign_id: { in: extraSignIds } },
              { object_key: { startsWith: "wlasl/" } },
            ],
          },
        });
        await tx.signAlias.deleteMany({ where: { sign_id: { in: extraSignIds } } });
        await tx.sign.updateMany({ where: { id: { in: extraSignIds } }, data: { published_revision: null } });
        await tx.signRevision.deleteMany({ where: { sign_id: { in: extraSignIds } } });
        await tx.sign.deleteMany({ where: { id: { in: extraSignIds } } });
        await tx.user.deleteMany({ where: { id: CATALOG_REVIEWER_ID } });
      });
    });

    const result = await seedCatalog(database, {
      videoDir: v1VideoDir,
      mediaRoot,
    });
    assert.ok(result.totalSigns >= 66);
    assert.equal(result.lessons, 7);
    if (existsSync(v1VideoDir)) {
      assert.equal(result.attachedVideos, 51);
    }

    const totalPublished = await database.sign.count({ where: { status: "published" } });
    assert.ok(totalPublished >= 66);

    const drinkSign = await database.sign.findFirst({ where: { gloss: "drink" }, select: { id: true } });
    assert.ok(drinkSign);
    const detailRes = await request(`/signs/${drinkSign.id}`);
    assert.equal(detailRes.status, 200);
    const detail = await detailRes.json();
    const videoAsset = detail.media.find(m => m.kind === "video" && !m.revoked_at);
    if (existsSync(v1VideoDir)) {
      assert.ok(videoAsset);
      assert.equal(videoAsset.url, `/api/v1/media/${videoAsset.id}`);

      const partialRes = await request(`/media/${videoAsset.id}`, {
        headers: { range: "bytes=0-1023" },
      });
      assert.equal(partialRes.status, 206);
      assert.equal(partialRes.headers.get("accept-ranges"), "bytes");
      assert.ok(partialRes.headers.get("content-range")?.startsWith("bytes 0-1023/"));
      const buf = Buffer.from(await partialRes.arrayBuffer());
      assert.equal(buf.length, 1024);
      assert.ok(buf.subarray(4, 8).toString("ascii") === "ftyp");

      // Reviewer revokes the asset -> /media/:id immediately returns 404
      const reviewer = await account("reviewer");
      const revokeRes = await reviewer.request(`/staff/media/${videoAsset.id}/revoke`, {
        method: "POST",
        body: { reason: "Rights expired" },
      });
      assert.equal(revokeRes.status, 200);
      assert.equal((await request(`/media/${videoAsset.id}`)).status, 404);
    }
  });
