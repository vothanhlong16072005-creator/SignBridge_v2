import { modelManifestSchema } from "@signbridge/ml-contract";
import { mediaUrl } from "../signs/published-content.js";
import { bundleUris } from "./model-bundle.js";

export interface PackAsset {
  object_key: string;
  bytes: bigint;
  sha256: string;
  uri?: string;
}

export const pilotModelVersion = "wave0-pilot";

export function packAssets(media: readonly PackAsset[]) {
  const assets = new Map<string, { uri: string; bytes: number; sha256: string }>();
  let bytes = 0;
  for (const asset of media) {
    const uri = asset.uri ?? mediaUrl(asset.object_key) ?? asset.object_key;
    const size = Number(asset.bytes);
    if (!Number.isSafeInteger(size) || size < 0 || !/^[a-f0-9]{64}$/.test(asset.sha256)) {
      throw new Error("Invalid pack asset metadata");
    }
    const previous = assets.get(uri);
    if (previous) {
      if (previous.sha256 !== asset.sha256 || previous.bytes !== size) throw new Error("Conflicting pack asset metadata");
      continue;
    }
    assets.set(uri, { uri, bytes: size, sha256: asset.sha256 });
    bytes += size;
  }
  if (!Number.isSafeInteger(bytes)) throw new Error("Invalid pack size");
  return {
    assets: [...assets.values()].sort((left, right) => left.uri < right.uri ? -1 : left.uri === right.uri ? 0 : 1),
    bytes,
  };
}

export function packModel(packId: string, model: {
  version: string; manifest: unknown; manifest_uri: string | null; runtime_bundle?: unknown;
}) {
  const manifest = modelManifestSchema.parse(model.manifest);
  if (manifest.version !== model.version || manifest.task !== "practice") throw new Error("Invalid pack model");
  const fixture_only = manifest.kind === "fixture" || manifest.deployment_scope === "runtime_parity_only";
  const pilotModelPath = `/api/v1/packs/${packId}/models/${encodeURIComponent(model.version)}/pilot-manifest.json`;
  const manifests_by_runtime = model.runtime_bundle ? bundleUris(packId, model.version) : undefined;
  const uri = manifests_by_runtime?.onnx ?? model.manifest_uri ??
    (manifest.kind === "fixture" && model.version === pilotModelVersion ? pilotModelPath : null);
  return { descriptor: { version: model.version, uri, fixture_only, ...(manifests_by_runtime && { manifests_by_runtime }) }, manifest };
}
