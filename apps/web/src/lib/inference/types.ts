import type { ModelManifest } from "@signbridge/ml-contract";

export type Point3D = readonly [number, number, number] | null;
export type HolisticFrame = readonly Point3D[];

export type InferenceMode = "onnx" | "mock-inference";

export interface InferencePrediction {
  label: string;
  confidence: number;
  probabilities: number[];
  modelVersion: string;
  mode: InferenceMode;
  insufficientSignal: boolean;
  reason?: string;
}

export interface InitWorkerPayload {
  manifest: ModelManifest;
  labels: readonly string[];
  mode: InferenceMode;
  modelUrl?: string | null;
  projectionOffsets?: readonly number[];
}

export interface PredictFramesPayload {
  requestId: string;
  frames: readonly HolisticFrame[];
  mirrored: boolean;
}

export type InferenceWorkerRequest =
  | { type: "init"; payload: InitWorkerPayload }
  | { type: "predict"; payload: PredictFramesPayload }
  | { type: "dispose" };

export type InferenceWorkerResponse =
  | { type: "ready"; mode: InferenceMode; modelVersion: string }
  | { type: "result"; requestId: string; prediction: InferencePrediction }
  | { type: "dropped"; requestId: string; droppedCount: number }
  | { type: "error"; requestId?: string; message: string };

