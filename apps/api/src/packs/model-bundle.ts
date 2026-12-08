import { isDeepStrictEqual } from "node:util";
import { modelManifestSchema } from "@signbridge/ml-contract";
import type { ModelManifest } from "@signbridge/ml-contract";
import { z } from "zod";
import { Database } from "../auth/database.js";
import { readConfig } from "../config.js";
import { ApiError } from "../http/api-error.js";
import { notFound } from "../signs/published-content.js";
import { readArtifact, sha256 } from "./artifact-file.js";

export const versionSegment = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/);
export const bundleFile = versionSegment;
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const storedManifest = z.object({ sha256: digest, manifest: modelManifestSchema });
export const runtimeBundle = z.object({ onnx: storedManifest, litert: storedManifest });
type Bundle = z.infer<typeof runtimeBundle>;
type Runtime = keyof Bundle;
const runtimes = ["onnx", "litert"] as const;
const manifestFile = (runtime: Runtime) => "manifest-" + runtime + ".json";

function modelFiles(manifest: ModelManifest) {
  return [manifest.artifact, manifest.label_map, manifest.golden, ...(manifest.reference_weights ? [manifest.reference_weights] : [])];
}

function runtimeIndependentFields(manifest: ModelManifest) {
  const { artifact, runtime, tensor_signature, benchmarked_devices, ...common } = manifest;
  return common;
}

export function bundleUris(packId: string, version: string) {
  const base = `/api/v1/packs/${packId}/models/${encodeURIComponent(version)}/`;
  return { onnx: base + manifestFile("onnx"), litert: base + manifestFile("litert") };
}

export async function registerBundle(database: Database, version: string) {
  const root = readConfig().MODEL_ARTIFACT_ROOT;
  versionSegment.parse(version);
  async function load(runtime: Runtime) {
    const raw = await readArtifact(root, version + "/" + manifestFile(runtime));
    const manifest = modelManifestSchema.parse(JSON.parse(raw.toString("utf8")));
    if (manifest.runtime !== runtime || manifest.version !== version || manifest.kind !== "trained" ||
        manifest.task !== "practice" || !manifest.artifact.uri.endsWith(runtime === "onnx" ? ".onnx" : ".tflite") ||
        (manifest.deployment_scope === "learner_practice" && manifest.training_data?.kind !== "real")) {
      throw new Error("Model bundle metadata does not match the requested version and runtime");
    }
    for (const asset of modelFiles(manifest)) {
      const name = bundleFile.parse(asset.uri);
      if (runtimes.some(item => manifestFile(item) === name)) throw new Error("Reserved model bundle filename");
      await readArtifact(root, version + "/" + name, asset);
    }
    return { sha256: sha256(raw), manifest };
  }
  const [onnx, litert] = await Promise.all(runtimes.map(load));
  if (!isDeepStrictEqual(runtimeIndependentFields(onnx.manifest), runtimeIndependentFields(litert.manifest))) {
    throw new Error("Runtime manifests disagree on model preprocessing or labels");
  }
  const bundle = { onnx, litert };
  const registered = await database.modelVersion.upsert({
    where: { version }, update: {},
    create: { version, role: "practice", manifest: onnx.manifest, manifest_hash: onnx.sha256, runtime_bundle: bundle },
  });
  if (registered.role !== "practice" || registered.manifest_hash !== onnx.sha256 ||
      !isDeepStrictEqual(runtimeBundle.safeParse(registered.runtime_bundle).data, bundle)) {
    throw new ApiError(409, "MODEL_VERSION_CONFLICT", "The model version is already registered");
  }
}

export async function readBundleFile(version: string, stored: unknown, file: string) {
  const bundle = runtimeBundle.parse(stored);
  const metadata = runtimes.flatMap(runtime => [
    { uri: manifestFile(runtime), sha256: bundle[runtime].sha256, bytes: undefined },
    ...modelFiles(bundle[runtime].manifest),
  ]).find(entry => entry.uri === file);
  if (!metadata) return notFound();
  return readArtifact(readConfig().MODEL_ARTIFACT_ROOT, version + "/" + file, metadata);
}
