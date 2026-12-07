import { preprocessLandmarks } from "@signbridge/landmark-core";
import {
  labelMapSchema,
  modelManifestSchema,
  type ModelManifest,
} from "@signbridge/ml-contract";
import pilotGolden from "@signbridge/ml-contract/fixtures/pilot-golden.json";
import pilotLabels from "@signbridge/ml-contract/fixtures/pilot-labels.json";
import pilotManifest from "@signbridge/ml-contract/fixtures/pilot-manifest.json";
import pilotProjection from "@signbridge/ml-contract/fixtures/pilot-projection.json";
import type { HolisticFrame, InferencePrediction } from "@/lib/inference/types";

export const PILOT_MANIFEST: ModelManifest =
  modelManifestSchema.parse(pilotManifest);
export const PILOT_LABELS: readonly string[] =
  labelMapSchema.parse(pilotLabels);
export const PILOT_PROJECTION_OFFSETS: readonly number[] =
  pilotProjection.offsets;

type SparsePoint = readonly [number, readonly [number, number, number]];

export function expandSparseFrame(
  sparsePoints: readonly SparsePoint[],
): HolisticFrame {
  const frame: Array<readonly [number, number, number] | null> = new Array(
    543,
  ).fill(null);
  for (const [index, values] of sparsePoints) {
    if (index >= 0 && index < 543) {
      frame[index] = values;
    }
  }
  return frame;
}

export function runSyntheticProjection(
  tensor: Float32Array,
  offsets: readonly number[],
): number[] {
  const scores = offsets.map((index) => Math.exp(tensor[index] ?? 0));
  const sum = scores.reduce((acc, value) => acc + value, 0);
  if (sum === 0) {
    return scores.map(() => 0);
  }
  return scores.map((score) => score / sum);
}

/**
 * Checks whether at least one hand region or required landmark subset has
 * non-null coordinates before evaluating a sign prediction.
 * Holistic landmark indices: pose 0..32, face 33..500, left hand 501..521, right hand 522..542.
 */
export function hasSufficientHandSignal(
  frames: readonly HolisticFrame[],
  manifest: ModelManifest,
): boolean {
  if (frames.length === 0) return false;
  let validRequiredPoints = 0;
  for (const frame of frames) {
    for (const index of manifest.landmark_indices) {
      if (frame[index] !== null && frame[index] !== undefined) {
        validRequiredPoints += 1;
      }
    }
  }
  return validRequiredPoints > 0;
}

export function probabilitiesToPrediction(
  probabilities: readonly number[],
  labels: readonly string[],
  manifest: ModelManifest,
  mode: InferencePrediction["mode"],
  insufficientSignal = false,
  reason?: string,
): InferencePrediction {
  let bestIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < probabilities.length; i += 1) {
    const score = probabilities[i] ?? 0;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return {
    label: labels[bestIdx] ?? "unknown",
    confidence: Math.max(0, bestScore),
    probabilities: [...probabilities],
    modelVersion: manifest.version,
    mode,
    insufficientSignal,
    reason,
  };
}

export function runMockInference(
  frames: readonly HolisticFrame[],
  manifest: ModelManifest = PILOT_MANIFEST,
  labels: readonly string[] = PILOT_LABELS,
  mirrored = true,
  projectionOffsets: readonly number[] = PILOT_PROJECTION_OFFSETS,
): InferencePrediction {
  if (!hasSufficientHandSignal(frames, manifest)) {
    return {
      label: "unknown",
      confidence: 0,
      probabilities: new Array(labels.length).fill(0),
      modelVersion: manifest.version,
      mode: "mock-inference",
      insufficientSignal: true,
      reason: "insufficient_hands",
    };
  }

  const tensor = preprocessLandmarks(frames, manifest, mirrored);
  const probabilities = runSyntheticProjection(tensor, projectionOffsets);
  return probabilitiesToPrediction(
    probabilities,
    labels,
    manifest,
    "mock-inference",
    false,
  );
}

export interface GoldenVerificationReport {
  ok: boolean;
  modelVersion: string;
  maxTensorDiff: number;
  maxProbDiff: number;
  topLabel: string;
  topProb: number;
}

export function verifyGoldenFixture(): GoldenVerificationReport {
  const sparseFrames = pilotGolden.frames as unknown as ReadonlyArray<
    readonly SparsePoint[]
  >;
  const frames = sparseFrames.map(expandSparseFrame);
  const tensor = preprocessLandmarks(
    frames,
    PILOT_MANIFEST,
    pilotGolden.mirrored,
  );

  let maxTensorDiff = 0;
  for (let i = 0; i < pilotGolden.tensor.length; i += 1) {
    const diff = Math.abs((tensor[i] ?? 0) - (pilotGolden.tensor[i] ?? 0));
    if (diff > maxTensorDiff) maxTensorDiff = diff;
  }

  const probabilities = runSyntheticProjection(
    tensor,
    PILOT_PROJECTION_OFFSETS,
  );
  let maxProbDiff = 0;
  for (let i = 0; i < pilotGolden.probabilities.length; i += 1) {
    const diff = Math.abs(
      (probabilities[i] ?? 0) - (pilotGolden.probabilities[i] ?? 0),
    );
    if (diff > maxProbDiff) maxProbDiff = diff;
  }

  const prediction = probabilitiesToPrediction(
    probabilities,
    PILOT_LABELS,
    PILOT_MANIFEST,
    "mock-inference",
    false,
  );

  return {
    ok: maxTensorDiff < 1e-6 && maxProbDiff < 1e-6,
    modelVersion: PILOT_MANIFEST.version,
    maxTensorDiff,
    maxProbDiff,
    topLabel: prediction.label,
    topProb: prediction.confidence,
  };
}

