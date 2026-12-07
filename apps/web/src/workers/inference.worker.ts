import { BoundedFrameQueue } from "@/lib/inference/bounded-queue";
import {
  PILOT_LABELS,
  PILOT_MANIFEST,
  PILOT_PROJECTION_OFFSETS,
  runMockInference,
} from "@/lib/inference/golden-runner";
import { OnnxInferenceEngine } from "@/lib/inference/onnx-engine";
import type {
  InferenceMode,
  InferenceWorkerRequest,
  InferenceWorkerResponse,
  InitWorkerPayload,
  PredictFramesPayload,
} from "@/lib/inference/types";

const MAX_PENDING_FRAMES = 2;

let currentMode: InferenceMode = "mock-inference";
let currentManifest = PILOT_MANIFEST;
let currentLabels = PILOT_LABELS;
let currentOffsets = PILOT_PROJECTION_OFFSETS;
let onnxEngine: OnnxInferenceEngine | null = null;
let processing = false;

const frameQueue = new BoundedFrameQueue<PredictFramesPayload>(MAX_PENDING_FRAMES);

function emit(message: InferenceWorkerResponse): void {
  self.postMessage(message);
}

async function handleInit(payload: InitWorkerPayload): Promise<void> {
  currentManifest = payload.manifest;
  currentLabels = payload.labels;
  currentOffsets = payload.projectionOffsets ?? PILOT_PROJECTION_OFFSETS;

  if (onnxEngine) {
    await onnxEngine.dispose();
    onnxEngine = null;
  }

  if (payload.mode === "onnx" && payload.modelUrl) {
    const engine = new OnnxInferenceEngine(currentManifest, currentLabels);
    await engine.load(payload.modelUrl);
    onnxEngine = engine;
    currentMode = "onnx";
  } else {
    currentMode = "mock-inference";
  }

  emit({
    type: "ready",
    mode: currentMode,
    modelVersion: currentManifest.version,
  });
}

async function drainQueue(): Promise<void> {
  if (processing) return;
  processing = true;
  try {
    while (frameQueue.size > 0) {
      const next = frameQueue.dequeue();
      if (!next) continue;
      try {
        const prediction =
          currentMode === "onnx" && onnxEngine
            ? await onnxEngine.predict(next.frames, next.mirrored)
            : runMockInference(
                next.frames,
                currentManifest,
                currentLabels,
                next.mirrored,
                currentOffsets,
              );
        emit({
          type: "result",
          requestId: next.requestId,
          prediction,
        });
      } catch (err) {
        emit({
          type: "error",
          requestId: next.requestId,
          message:
            err instanceof Error ? err.message : "Worker inference error",
        });
      }
    }
  } finally {
    processing = false;
  }
}

self.onmessage = (event: MessageEvent<InferenceWorkerRequest>) => {
  const msg = event.data;
  if (msg.type === "init") {
    void handleInit(msg.payload).catch((err) => {
      emit({
        type: "error",
        message: err instanceof Error ? err.message : "Worker init failed",
      });
    });
    return;
  }

  if (msg.type === "predict") {
    const outcome = frameQueue.enqueue(msg.payload);
    if (outcome.droppedItem) {
      emit({
        type: "dropped",
        requestId: outcome.droppedItem.requestId,
        droppedCount: outcome.droppedCount,
      });
    }
    void drainQueue();
    return;
  }

  if (msg.type === "dispose") {
    frameQueue.clear();
    void onnxEngine?.dispose();
    onnxEngine = null;
  }
};

