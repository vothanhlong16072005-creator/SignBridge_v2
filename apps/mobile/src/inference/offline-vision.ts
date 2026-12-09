import { preprocessLandmarks } from "@signbridge/landmark-core";
import { modelManifestSchema, type ModelManifest } from "@signbridge/ml-contract";
import pilotGolden from "@signbridge/ml-contract/fixtures/pilot-golden.json";
import pilotLabels from "@signbridge/ml-contract/fixtures/pilot-labels.json";
import pilotManifest from "@signbridge/ml-contract/fixtures/pilot-manifest.json";
import pilotProjection from "@signbridge/ml-contract/fixtures/pilot-projection.json";
import {
  SignBridgeVisionNative,
  type GoldenFixtureParityResult,
  type VisionPredictionResult,
} from "../../modules/signbridge-vision/src";

export type AppLifecycleState =
  | "active"
  | "background"
  | "inactive"
  | "unknown"
  | "extension";

export interface AppStateLike {
  addEventListener: (
    event: "change",
    handler: (state: AppLifecycleState) => void,
  ) => { remove: () => void };
}

export interface VisionCameraController {
  isNativeAvailable: boolean;
  loadPackModel: (params: {
    modelUri: string | null;
    labelsUri: string | null;
    manifestJson?: string | null;
  }) => Promise<"litert" | "fixture-fallback">;
  startSession: () => Promise<boolean>;
  stopSession: () => Promise<void>;
  startCapture: () => Promise<void>;
  stopAndPredict: (params: {
    mirrored: boolean;
    targetGloss: string;
    captureStartMs: number;
  }) => Promise<VisionPredictionResult & { runtime: "litert" | "fixture-fallback" }>;
  stopAndExtractLandmarks: (params: {
    mirrored: boolean;
  }) => Promise<{
    landmarks: [number, number, number][][];
    framesCaptured: number;
    previewFps: number;
    runtime: "litert" | "fixture-fallback";
  }>;
  evaluateGoldenParity: (params: {
    manifestJson: string;
    goldenJsonPath: string;
    modelPath: string;
    labelsPath: string;
  }) => Promise<GoldenFixtureParityResult[]>;
}

/**
 * Registers an AppState listener that immediately stops CameraX capture & session
 * whenever the app moves to background or inactive state.
 */
export function bindCameraAppStateCleanup(
  appState: AppStateLike,
  onStopCamera: () => Promise<void> | void,
): () => void {
  const subscription = appState.addEventListener("change", (nextState) => {
    if (nextState !== "active") {
      void onStopCamera();
    }
  });
  return () => {
    subscription.remove();
  };
}

function expandSparseFrame(
  sparse: ReadonlyArray<readonly [number, readonly [number, number, number]]>,
): ReadonlyArray<readonly [number, number, number] | null> {
  const frame: Array<readonly [number, number, number] | null> = Array.from(
    { length: 543 },
    () => null,
  );
  for (const [idx, coords] of sparse) {
    if (idx >= 0 && idx < 543) {
      frame[idx] = coords;
    }
  }
  return frame;
}

function runSyntheticProjection(
  tensor: Float32Array,
  offsets: readonly number[],
): number[] {
  const scores = offsets.map((index) => Math.exp(tensor[index] ?? 0));
  const sum = scores.reduce((acc, value) => acc + value, 0);
  if (sum === 0) return scores.map(() => 0);
  return scores.map((score) => score / sum);
}

/**
 * Fallback deterministic fixture classifier matching @signbridge/ml-contract
 * used when running in JS test environments or fixture-only pilot packs.
 */
export function runPilotFixtureInference(
  mirrored: boolean,
): VisionPredictionResult {
  const gestureEndMs = Date.now();
  const manifest: ModelManifest = modelManifestSchema.parse(pilotManifest);
  const sparseFrames = pilotGolden.frames as unknown as ReadonlyArray<
    readonly (readonly [number, readonly [number, number, number]])[]
  >;
  const frames = sparseFrames.map(expandSparseFrame);

  const prepStart = Date.now();
  const tensor = preprocessLandmarks(frames, manifest, mirrored);
  const preprocessMs = Math.max(1, Date.now() - prepStart);

  const inferStart = Date.now();
  const probabilities = runSyntheticProjection(tensor, pilotProjection.offsets);
  let bestIdx = 0;
  for (let i = 1; i < probabilities.length; i += 1) {
    if ((probabilities[i] ?? 0) > (probabilities[bestIdx] ?? 0)) {
      bestIdx = i;
    }
  }
  const confidence = probabilities[bestIdx] ?? 0;
  const label = pilotLabels[bestIdx] ?? "unknown";
  const inferenceMs = Math.max(1, Date.now() - inferStart);
  const totalMs = Math.max(1, Date.now() - gestureEndMs);

  return {
    label,
    confidence,
    probabilities,
    insufficientSignal: confidence < manifest.confidence_threshold,
    preprocessMs,
    inferenceMs,
    totalMs,
    previewFps: 30,
    framesCaptured: frames.length,
  };
}

export function createOfflineVisionController(): VisionCameraController {
  let activeRuntime: "litert" | "fixture-fallback" = "fixture-fallback";
  let modelLoaded = false;

  return {
    isNativeAvailable: Boolean(SignBridgeVisionNative),

    loadPackModel: async ({ modelUri, labelsUri, manifestJson }) => {
      if (SignBridgeVisionNative && modelUri && labelsUri && manifestJson) {
        const ok = await SignBridgeVisionNative.loadModel(
          modelUri,
          manifestJson,
          labelsUri,
        );
        if (ok) {
          activeRuntime = "litert";
          modelLoaded = true;
          return "litert";
        }
      }
      activeRuntime = "fixture-fallback";
      modelLoaded = true;
      return "fixture-fallback";
    },

    startSession: async () => {
      if (SignBridgeVisionNative) {
        return SignBridgeVisionNative.startSession();
      }
      return true;
    },

    stopSession: async () => {
      if (SignBridgeVisionNative) {
        await SignBridgeVisionNative.stopSession();
      }
    },

    startCapture: async () => {
      if (SignBridgeVisionNative) {
        await SignBridgeVisionNative.startCapture();
      }
    },

    stopAndPredict: async ({ mirrored, captureStartMs }) => {
      if (SignBridgeVisionNative && modelLoaded && activeRuntime === "litert") {
        const res = await SignBridgeVisionNative.stopAndPredict(mirrored);
        return {
          ...res,
          totalMs: Math.max(res.totalMs, Date.now() - captureStartMs),
          runtime: "litert",
        };
      }
      const fallback = runPilotFixtureInference(mirrored);
      return {
        ...fallback,
        runtime: "fixture-fallback",
      };
    },

    stopAndExtractLandmarks: async ({ mirrored }) => {
      if (SignBridgeVisionNative) {
        const res = await SignBridgeVisionNative.stopAndExtractLandmarks(mirrored);
        return {
          landmarks: res.frames,
          framesCaptured: res.framesCaptured,
          previewFps: res.previewFps,
          runtime: activeRuntime,
        };
      }
      const manifest: ModelManifest = modelManifestSchema.parse(pilotManifest);
      const sparseFrames = pilotGolden.frames as unknown as ReadonlyArray<
        readonly (readonly [number, readonly [number, number, number]])[]
      >;
      const landmarks: [number, number, number][][] = sparseFrames
        .slice(0, 300)
        .map((sparse) => {
          const dense = expandSparseFrame(sparse);
          return manifest.landmark_indices.map((idx) => {
            const pt = dense[idx];
            if (!pt) return [0, 0, 0];
            return [mirrored ? 1 - pt[0] : pt[0], pt[1], pt[2]];
          });
        });
      while (landmarks.length < 2 && landmarks.length > 0) {
        landmarks.push(landmarks[0]!);
      }
      return {
        landmarks,
        framesCaptured: landmarks.length,
        previewFps: 30,
        runtime: "fixture-fallback",
      };
    },

    evaluateGoldenParity: async ({
      manifestJson,
      goldenJsonPath,
      modelPath,
      labelsPath,
    }) => {
      if (!SignBridgeVisionNative) {
        throw new Error("SignBridgeVision native module is unavailable");
      }
      return SignBridgeVisionNative.evaluateGoldenFixtures(
        manifestJson,
        goldenJsonPath,
        modelPath,
        labelsPath,
      );
    },
  };
}
