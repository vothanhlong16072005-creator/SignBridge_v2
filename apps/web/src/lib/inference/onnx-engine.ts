import { preprocessLandmarks } from "@signbridge/landmark-core";
import type { ModelManifest } from "@signbridge/ml-contract";
import {
  hasSufficientHandSignal,
  probabilitiesToPrediction,
} from "@/lib/inference/golden-runner";
import type { HolisticFrame, InferencePrediction } from "@/lib/inference/types";

type OrtModule = typeof import("onnxruntime-web");

function softmax(values: ArrayLike<number>): number[] {
  const arr = Array.from(values);
  if (arr.length === 0) return [];
  const max = Math.max(...arr);
  const exps = arr.map((v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return sum === 0 ? exps.map(() => 0) : exps.map((v) => v / sum);
}

export class OnnxInferenceEngine {
  private ort: OrtModule | null = null;
  private session: import("onnxruntime-web").InferenceSession | null = null;

  constructor(
    private readonly manifest: ModelManifest,
    private readonly labels: readonly string[],
  ) {}

  async load(modelUrl: string): Promise<void> {
    const ort = await import("onnxruntime-web");
    ort.env.wasm.numThreads = 1;
    if (typeof window !== "undefined") {
      ort.env.wasm.wasmPaths = "/ort/";
    }
    this.ort = ort;
    this.session = await ort.InferenceSession.create(modelUrl, {
      executionProviders: ["wasm"],
    });
  }

  async predict(
    frames: readonly HolisticFrame[],
    mirrored: boolean,
  ): Promise<InferencePrediction> {
    if (!this.ort || !this.session) {
      throw new Error("ONNX session has not been initialized");
    }
    if (!hasSufficientHandSignal(frames, this.manifest)) {
      return {
        label: "unknown",
        confidence: 0,
        probabilities: new Array(this.labels.length).fill(0),
        modelVersion: this.manifest.version,
        mode: "onnx",
        insufficientSignal: true,
        reason: "insufficient_hands",
      };
    }

    const inputData = preprocessLandmarks(frames, this.manifest, mirrored);
    const [seqLen, landmarks, axes] = this.manifest.input_shape;
    const tensor = new this.ort.Tensor("float32", inputData, [
      1,
      seqLen,
      landmarks,
      axes,
    ]);

    const inputName = this.session.inputNames[0];
    if (!inputName) {
      throw new Error("ONNX model exposes no input tensor name");
    }

    const outputs = await this.session.run({ [inputName]: tensor });
    const outputName = this.session.outputNames[0];
    const outputTensor = outputName ? outputs[outputName] : undefined;
    if (!outputTensor) {
      throw new Error("ONNX model produced no output tensor");
    }

    const raw = outputTensor.data as Float32Array;
    const sum = Array.from(raw).reduce((acc, v) => acc + v, 0);
    const alreadyProbabilities =
      raw.every((v) => v >= 0 && v <= 1) && Math.abs(sum - 1) < 1e-3;
    const probabilities = alreadyProbabilities
      ? Array.from(raw)
      : softmax(raw);

    return probabilitiesToPrediction(
      probabilities,
      this.labels,
      this.manifest,
      "onnx",
      false,
    );
  }

  async dispose(): Promise<void> {
    if (this.session) {
      await this.session.release();
      this.session = null;
    }
  }
}

