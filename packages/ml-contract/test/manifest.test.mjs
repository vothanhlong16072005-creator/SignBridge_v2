import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { labelMapSchema, modelManifestSchema } from "../dist/index.js";

const root = new URL("../fixtures/", import.meta.url);
const read = async (name) => JSON.parse(await readFile(new URL(name, root), "utf8"));
const manifest = await read("pilot-manifest.json");

test("synthetic manifest, byte sizes and digests match the frozen fixture bytes", async () => {
  assert.doesNotThrow(() => modelManifestSchema.parse(manifest));
  assert.equal(manifest.kind, "fixture");
  for (const asset of [manifest.artifact, manifest.label_map, manifest.golden]) {
    const bytes = await readFile(new URL(asset.uri, root));
    assert.equal(bytes.length, asset.bytes);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), asset.sha256);
  }
  const labels = labelMapSchema.parse(await read(manifest.label_map.uri));
  assert.equal(labels.length, manifest.output_classes);
  assert.equal(new Set(labels).size, 10);
  assert.deepEqual(manifest.benchmarked_devices, []);
});

test("manifest rejects feature index aliasing, shape mismatch and false runtime claims", () => {
  for (const change of [{ landmark_indices: [0, 0, 522] }, { landmark_indices: [0, 468, 543] },
    { input_shape: [2, 2, 3] }, { kind: "trained" }, { confidence_threshold: 1.1 }]) {
    assert.equal(modelManifestSchema.safeParse({ ...manifest, ...change }).success, false);
  }
  assert.equal(labelMapSchema.safeParse(["apple", "apple"]).success, false);
});
