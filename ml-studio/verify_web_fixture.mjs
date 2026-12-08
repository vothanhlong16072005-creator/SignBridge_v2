import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { preprocessLandmarks } from "../packages/landmark-core/dist/index.js";
import { modelManifestSchema } from "../packages/ml-contract/dist/index.js";

const real = new URL("./artifacts/asl-practice-popsign-1/", import.meta.url);
const directory = process.argv[2] ? pathToFileURL(resolve(process.argv[2]) + sep)
  : existsSync(new URL("manifest-onnx.json", real)) ? real
  : new URL("./artifacts/asl-practice-baseline-1/", import.meta.url);
const read = name => JSON.parse(readFileSync(new URL(name, directory), "utf8"));
const manifests = ["manifest-onnx.json", "manifest-litert.json"].map(name => modelManifestSchema.parse(read(name)));
const golden = read("golden_fixtures.json");
const require = createRequire(new URL("../apps/web/package.json", import.meta.url));
const ort = require("onnxruntime-web");
ort.env.wasm.numThreads = 1;
const onnx = manifests.find(manifest => manifest.runtime === "onnx");
const session = await ort.InferenceSession.create(readFileSync(new URL(onnx.artifact.uri, directory)), {
  executionProviders: ["wasm"],
});
let maxDelta = 0;
let webCases = 0;
for (const manifest of manifests) {
  for (const { frames, mirrored, tensor, probabilities, top_5 } of golden.cases) {
    const denseFrames = frames.map(points => {
      const frame = new Array(543).fill(null);
      for (const [index, point] of points) frame[index] = point.map(value => value ?? NaN);
      return frame;
    });
    const actual = preprocessLandmarks(denseFrames, manifest, mirrored);
    if (actual.length !== tensor.length || actual.some((value, index) => value !== tensor[index])) {
      throw new Error("landmark-core diverges from Python golden tensors");
    }
    if (manifest.runtime === "onnx") {
      const batch = new ort.Tensor("float32", actual, [1, ...manifest.input_shape]);
      const outputs = await session.run({ [session.inputNames[0]]: batch });
      const scores = Array.from(outputs[session.outputNames[0]].data);
      if (scores.length !== probabilities.length || scores.some(value => !Number.isFinite(value))) {
        throw new Error("Invalid ONNX Web output");
      }
      maxDelta = Math.max(maxDelta, ...scores.map((value, index) => Math.abs(value - probabilities[index])));
      if (scores.indexOf(Math.max(...scores)) !== top_5[0].label_index) throw new Error("ONNX Web top-1 disagrees");
      webCases++;
    }
  }
}
await session.release();
if (maxDelta >= 0.01 || webCases !== golden.cases.length) throw new Error("ONNX Web parity failed");
process.stdout.write(`${onnx.version}: ${webCases} golden tensors match on both manifests, ONNX Web top-1 100%, max Δ ${maxDelta}\n`);
