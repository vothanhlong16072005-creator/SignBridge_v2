import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { modelManifestSchema, type ModelManifest } from "@signbridge/ml-contract";
import type { SignBridgeMobileClient } from "@/lib/api/client";
import { getMobileEnvConfig } from "@/lib/env";
import type {
  CachedSignRecord,
  OfflineRepository,
} from "@/storage/offline-repository";

type PackManifest = z.infer<typeof contracts.packManifest>;
type LessonDetail = z.infer<typeof contracts.lessonDetail>;

export interface PackFileSystem {
  joinUri: (...segments: string[]) => string;
  getRootUri: () => string;
  ensureDir: (dirUri: string) => Promise<void>;
  exists: (uri: string) => Promise<boolean>;
  downloadToFile: (url: string, targetFileUri: string) => Promise<void>;
  getFileSize: (fileUri: string) => Promise<number>;
  sha256File: (fileUri: string) => Promise<string>;
  readTextFile: (fileUri: string) => Promise<string>;
  moveDirAtomic: (sourceDirUri: string, targetDirUri: string) => Promise<void>;
  deleteDirIfExists: (dirUri: string) => Promise<void>;
  listSubdirs: (dirUri: string) => Promise<string[]>;
}

export function selectRuntimeManifestUri(manifest: PackManifest): string | null {
  return (
    manifest.model_manifest.manifests_by_runtime?.litert ??
    manifest.model_manifest.uri ??
    null
  );
}

export function resolveRemoteUri(uri: string, baseUri: string): string {
  if (/^https?:\/\//i.test(uri)) return uri;
  return new URL(uri, baseUri).toString();
}

function fileNameFromUri(uri: string, fallbackIndex: number): string {
  try {
    const parsed = new URL(uri);
    const parts = parsed.pathname.split("/").filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last;
  } catch {
    const parts = uri.split("/").filter(Boolean);
    const last = parts[parts.length - 1];
    if (last) return last;
  }
  return `asset-${fallbackIndex}`;
}

export interface DownloadPackResult {
  packId: string;
  revision: number;
  packDirUri: string;
  modelUri: string | null;
  labelsUri: string | null;
  verifiedFiles: number;
}

async function verifyDownloadedAsset(
  fs: PackFileSystem,
  localUri: string,
  expectedBytes: number,
  expectedSha256: string,
): Promise<void> {
  const actualBytes = await fs.getFileSize(localUri);
  if (actualBytes !== expectedBytes) {
    throw new Error(
      `Kích thước tệp không khớp (mong đợi ${expectedBytes} B, thực tế ${actualBytes} B)`,
    );
  }
  const actualSha = (await fs.sha256File(localUri)).toLowerCase();
  if (actualSha !== expectedSha256.toLowerCase()) {
    throw new Error("Mã kiểm tra SHA-256 không khớp cho gói tải về.");
  }
}

export async function downloadAndActivatePack(input: {
  uid: string;
  packId: string;
  revision?: number;
  baseUrl?: string;
  client: SignBridgeMobileClient;
  repo: OfflineRepository;
  fs: PackFileSystem;
}): Promise<DownloadPackResult> {
  const apiBaseUrl = input.baseUrl ?? getMobileEnvConfig().apiBaseUrl;
  const manifest = await input.client.packManifest(input.packId, input.revision);
  const rev = manifest.revision;

  const stagingDirUri = input.fs.joinUri("staging", input.packId, String(rev));
  const finalDirUri = input.fs.joinUri("packs", input.packId, String(rev));

  // Always start from a clean staging directory for this (packId, rev)
  await input.fs.deleteDirIfExists(stagingDirUri);
  await input.fs.ensureDir(stagingDirUri);

  const localAssetsByRemoteUri = new Map<string, string>();
  let verifiedFiles = 0;

  // 1. Download and verify all pack assets into staging/<packId>/<rev>/
  for (let idx = 0; idx < manifest.assets.length; idx += 1) {
    const asset = manifest.assets[idx]!;
    const resolvedAssetUrl = resolveRemoteUri(asset.uri, apiBaseUrl);
    const fileName = fileNameFromUri(resolvedAssetUrl, idx);
    const stagedFileUri = `${stagingDirUri}/${fileName}`;
    await input.fs.downloadToFile(resolvedAssetUrl, stagedFileUri);
    await verifyDownloadedAsset(input.fs, stagedFileUri, asset.bytes, asset.sha256);
    localAssetsByRemoteUri.set(asset.uri, `${finalDirUri}/${fileName}`);
    localAssetsByRemoteUri.set(resolvedAssetUrl, `${finalDirUri}/${fileName}`);
    verifiedFiles += 1;
  }

  // 2. Resolve runtime-specific LiteRT manifest if available
  const runtimeManifestUri = selectRuntimeManifestUri(manifest);
  let modelUri: string | null = null;
  let labelsUri: string | null = null;

  if (runtimeManifestUri && !manifest.model_manifest.fixture_only) {
    const resolvedManifestUrl = resolveRemoteUri(runtimeManifestUri, apiBaseUrl);
    const stagedManifestUri = `${stagingDirUri}/model-manifest.json`;
    await input.fs.downloadToFile(resolvedManifestUrl, stagedManifestUri);
    const rawManifest = JSON.parse(await input.fs.readTextFile(stagedManifestUri));
    const parsedModel: ModelManifest = modelManifestSchema.parse(rawManifest);

    const resolvedArtifactUrl = resolveRemoteUri(parsedModel.artifact.uri, resolvedManifestUrl);
    const artifactName = fileNameFromUri(resolvedArtifactUrl, 900);
    const stagedArtifactUri = `${stagingDirUri}/${artifactName}`;
    await input.fs.downloadToFile(resolvedArtifactUrl, stagedArtifactUri);
    await verifyDownloadedAsset(
      input.fs,
      stagedArtifactUri,
      parsedModel.artifact.bytes,
      parsedModel.artifact.sha256,
    );
    modelUri = `${finalDirUri}/${artifactName}`;
    verifiedFiles += 1;

    const resolvedLabelsUrl = resolveRemoteUri(parsedModel.label_map.uri, resolvedManifestUrl);
    const labelsName = fileNameFromUri(resolvedLabelsUrl, 901);
    const stagedLabelsUri = `${stagingDirUri}/${labelsName}`;
    await input.fs.downloadToFile(resolvedLabelsUrl, stagedLabelsUri);
    await verifyDownloadedAsset(
      input.fs,
      stagedLabelsUri,
      parsedModel.label_map.bytes,
      parsedModel.label_map.sha256,
    );
    labelsUri = `${finalDirUri}/${labelsName}`;
    verifiedFiles += 1;
  }

  // 3. Atomic directory move staging/<packId>/<rev> -> packs/<packId>/<rev>
  await input.fs.moveDirAtomic(stagingDirUri, finalDirUri);

  // 4. Hydrate lessons and signs metadata for this pack so offline lessons run 100% locally
  const lessonsPage = await input.client.lessons({ limit: 50 }).catch(() => ({
    items: [],
    next_cursor: null,
  }));
  const packLessons: LessonDetail[] = [];
  const signIds = new Set<string>();
  for (const summary of lessonsPage.items) {
    if (summary.pack_id !== input.packId) continue;
    const detail = await input.client
      .lesson(summary.lesson_id, summary.revision)
      .catch(() => null);
    if (detail) {
      packLessons.push(detail);
      for (const step of detail.steps) {
        signIds.add(step.sign_id);
      }
    }
  }

  const cachedSigns: CachedSignRecord[] = [];
  for (const signId of signIds) {
    const sign = await input.client.sign(signId).catch(() => null);
    if (!sign) continue;
    const primaryVideo = sign.media.find(
      (m) => m.kind === "video" && m.is_primary && !m.revoked_at,
    );
    const primaryPoster = sign.media.find(
      (m) => m.kind === "poster" && !m.revoked_at,
    );
    cachedSigns.push({
      sign,
      localVideoUri: primaryVideo
        ? (localAssetsByRemoteUri.get(primaryVideo.object_key) ?? null)
        : null,
      localPosterUri: primaryPoster
        ? (localAssetsByRemoteUri.get(primaryPoster.object_key) ?? null)
        : null,
    });
  }

  // 5. Commit SQLite active pointer ONLY AFTER staging -> immutable revision swap
  await input.repo.commitActivePack({
    uid: input.uid,
    packId: input.packId,
    revision: rev,
    packDirUri: finalDirUri,
    modelVersion: manifest.model_manifest.version,
    modelUri,
    labelsUri,
    manifest,
    lessons: packLessons,
    signs: cachedSigns,
  });

  return {
    packId: input.packId,
    revision: rev,
    packDirUri: finalDirUri,
    modelUri,
    labelsUri,
    verifiedFiles,
  };
}

/**
 * Cleans incomplete staging directories and unreferenced orphaned pack revisions
 * on startup after any crash before SQLite pointer commit.
 */
export async function cleanupOrphanedPacks(
  repo: OfflineRepository,
  fs: PackFileSystem,
): Promise<{ cleanedStaging: boolean; removedOrphanRevisions: string[] }> {
  const stagingRoot = fs.joinUri("staging");
  const hadStaging = await fs.exists(stagingRoot);
  if (hadStaging) {
    await fs.deleteDirIfExists(stagingRoot);
  }

  const committed = await repo.listAllCommittedPackPaths();
  const activeSet = new Set(
    committed.map((c) => `${c.packId}/${c.activeRevision}`),
  );

  const removedOrphanRevisions: string[] = [];
  const packsRoot = fs.joinUri("packs");
  const packDirs = await fs.listSubdirs(packsRoot);
  for (const packDir of packDirs) {
    const packId = packDir.split(/[\\/]/).pop() ?? "";
    const revDirs = await fs.listSubdirs(packDir);
    for (const revDir of revDirs) {
      const rev = revDir.split(/[\\/]/).pop() ?? "";
      if (!activeSet.has(`${packId}/${rev}`)) {
        await fs.deleteDirIfExists(revDir);
        removedOrphanRevisions.push(`${packId}/${rev}`);
      }
    }
  }

  return {
    cleanedStaging: hadStaging,
    removedOrphanRevisions,
  };
}
