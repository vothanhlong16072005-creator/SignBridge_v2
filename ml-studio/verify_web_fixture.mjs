import { readFileSync } from "node:fs";
import { preprocessLandmarks } from "../packages/landmark-core/dist/index.js";
import { modelManifestSchema } from "../packages/ml-contract/dist/index.js";

const directory = new URL("./artifacts/asl-practice-baseline-1/", import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name, directory), "utf8"));
const manifests = ["manifest-onnx.json", "manifest-litert.json"].map(name => modelManifestSchema.parse(read(name)));
const golden = read("golden_fixtures.json");
for (const manifest of manifests) {
  for (const { frames, mirrored, tensor } of golden.cases) {
    const denseFrames = frames.map(points => {
      const frame = new Array(543).fill(null);
      for (const [index, point] of points) frame[index] = point.map(value => value ?? NaN);
      return frame;
    });
    const actual = preprocessLandmarks(denseFrames, manifest, mirrored);
    if (actual.length !== tensor.length || actual.some((value, index) => value !== tensor[index])) {
      throw new Error("landmark-core diverges from Python golden tensors");
    }
  }
}
process.stdout.write(`landmark-core matches ${golden.cases.length} golden tensors for both manifests\n`);
