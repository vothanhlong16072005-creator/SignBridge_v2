import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { modelManifestSchema } from "@signbridge/ml-contract";
import { preprocessLandmarks } from "../dist/index.js";

const fixture = async (name) => JSON.parse(await readFile(
  new URL(import.meta.resolve("@signbridge/ml-contract/fixtures/" + name)), "utf8"));
const manifest = modelManifestSchema.parse(await fixture("pilot-manifest.json"));
const golden = await fixture(manifest.golden.uri);
const frame = (points) => {
  const result = new Array(543).fill(null);
  for (const [index, values] of points) result[index] = values;
  return result;
};

test("golden sparse capture expands to expected dense tensor and synthetic class probabilities", async () => {
  const input = golden.frames.map(frame);
  const tensor = preprocessLandmarks(input, manifest, golden.mirrored);
  assert.deepEqual([...tensor], golden.tensor);
  const projection = await fixture(manifest.artifact.uri);
  const scores = projection.offsets.map((index) => Math.exp(tensor[index]));
  const sum = scores.reduce((a, b) => a + b, 0);
  scores.forEach((score, i) => assert.ok(Math.abs(score / sum - golden.probabilities[i]) < 1e-7));
});

test("unmirrors x only, fills NaN and missing points before padding, preserves input", () => {
  const capture = frame([[0, [0.25, NaN, -0.5]]]);
  const tensor = preprocessLandmarks([capture], manifest, true);
  assert.deepEqual([...tensor].slice(0, 3), [0.75, 0, -0.5]);
  assert.deepEqual([...tensor].slice(3), Array(15).fill(0));
  assert.equal(capture[0][0], 0.25);
  const partial = frame([[0, [NaN, 0.25, NaN]]]);
  assert.deepEqual([...preprocessLandmarks([partial], manifest, true)].slice(0, 3), [0, 0.25, 0]);
});

test("samples endpoints in long captures; an empty or malformed capture fails", () => {
  const frames = [0, 0.5, 1].map(x => frame([[0, [x, 0, 0]]]));
  const tensor = preprocessLandmarks(frames, manifest, false);
  assert.equal(tensor[0], 0);
  assert.equal(tensor[9], 1);
  assert.throws(() => preprocessLandmarks([], manifest, false));
  assert.throws(() => preprocessLandmarks([[]], manifest, false));
  assert.throws(() => preprocessLandmarks([frame([[0, [Infinity, 0, 0]]])], manifest, false));
});
