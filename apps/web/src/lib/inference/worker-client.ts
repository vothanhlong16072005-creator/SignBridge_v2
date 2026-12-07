import { BoundedFrameQueue } from "@/lib/inference/bounded-queue";
import {
  PILOT_LABELS,
  PILOT_MANIFEST,
  PILOT_PROJECTION_OFFSETS,
  runMockInference,
} from "@/lib/inference/golden-runner";
import type {
  HolisticFrame,
  InferenceMode,
  InferencePrediction,
  InferenceWorkerResponse,
  InitWorkerPayload,
  PredictFramesPayload,
} from "@/lib/inference/types";
import { createUuidV4 } from "@/lib/utils/uuid";

export interface InferenceClientStats {
  droppedFrames: number;
  mode: InferenceMode;
  modelVersion: string;
}

export interface EdgeInferenceClient {
  init(config?: Partial<InitWorkerPayload>): Promise<{
    mode: InferenceMode;
    modelVersion: string;
  }>;
  predict(
    frames: readonly HolisticFrame[],
    mirrored: boolean,
  ): Promise<InferencePrediction | null>;
  getStats(): InferenceClientStats;
  dispose(): void;
}

interface PendingResolver {
  resolve: (prediction: InferencePrediction | null) => void;
  reject: (err: Error) => void;
}

/**
 * Main-thread Edge AI client that offloads preprocessing and ONNX / mock
 * inference to a Web Worker when available, enforcing a bounded frame queue
 * so stale frames are dropped rather than stalling the UI.
 */
export function createEdgeInferenceClient(options?: {
  forceInlineFallback?: boolean;
  maxQueueSize?: number;
}): EdgeInferenceClient {
  const maxQueueSize = options?.maxQueueSize ?? 2;
  const canUseWorker =
    !options?.forceInlineFallback && typeof Worker !== "undefined";

  let worker: Worker | null = null;
  let mode: InferenceMode = "mock-inference";
  let manifest = PILOT_MANIFEST;
  let labels = PILOT_LABELS;
  let projectionOffsets = PILOT_PROJECTION_OFFSETS;
  let droppedFrames = 0;

  const pendingMap = new Map<string, PendingResolver>();
  const inlineQueue = new BoundedFrameQueue<PredictFramesPayload>(maxQueueSize);
  let inlineBusy = false;

  const settleInlineNext = async (): Promise<void> => {
    if (inlineBusy) return;
    inlineBusy = true;
    try {
      while (inlineQueue.size > 0) {
        const next = inlineQueue.dequeue();
        if (!next) continue;
        const resolver = pendingMap.get(next.requestId);
        pendingMap.delete(next.requestId);
        if (!resolver) continue;
        try {
          const prediction = runMockInference(
            next.frames,
            manifest,
            labels,
            next.mirrored,
            projectionOffsets,
          );
          resolver.resolve(prediction);
        } catch (err) {
          resolver.reject(
            err instanceof Error ? err : new Error("Inline inference error"),
          );
        }
      }
    } finally {
      inlineBusy = false;
    }
  };

  return {
    async init(config = {}) {
      manifest = config.manifest ?? PILOT_MANIFEST;
      labels = config.labels ?? PILOT_LABELS;
      projectionOffsets = config.projectionOffsets ?? PILOT_PROJECTION_OFFSETS;
      const targetMode: InferenceMode =
        config.mode ?? (config.modelUrl ? "onnx" : "mock-inference");

      if (!canUseWorker) {
        mode = "mock-inference";
        return { mode, modelVersion: manifest.version };
      }

      if (!worker) {
        worker = new Worker(
          new URL("../../workers/inference.worker.ts", import.meta.url),
          { type: "module" },
        );
      }

      return new Promise((resolve, reject) => {
        if (!worker) {
          resolve({ mode: "mock-inference", modelVersion: manifest.version });
          return;
        }

        const onMessage = (event: MessageEvent<InferenceWorkerResponse>) => {
          const msg = event.data;
          if (msg.type === "ready") {
            mode = msg.mode;
            resolve({ mode: msg.mode, modelVersion: msg.modelVersion });
            return;
          }
          if (msg.type === "dropped") {
            droppedFrames = msg.droppedCount;
            const droppedPending = pendingMap.get(msg.requestId);
            pendingMap.delete(msg.requestId);
            droppedPending?.resolve(null);
            return;
          }
          if (msg.type === "result") {
            const pending = pendingMap.get(msg.requestId);
            pendingMap.delete(msg.requestId);
            pending?.resolve(msg.prediction);
            return;
          }
          if (msg.type === "error") {
            if (msg.requestId) {
              const pending = pendingMap.get(msg.requestId);
              pendingMap.delete(msg.requestId);
              pending?.reject(new Error(msg.message));
            } else {
              reject(new Error(msg.message));
            }
          }
        };

        worker.onmessage = onMessage;
        worker.postMessage({
          type: "init",
          payload: {
            manifest,
            labels,
            mode: targetMode,
            modelUrl: config.modelUrl ?? null,
            projectionOffsets,
          },
        });
      });
    },

    async predict(frames, mirrored) {
      const requestId = createUuidV4();

      if (worker) {
        return new Promise((resolve, reject) => {
          pendingMap.set(requestId, { resolve, reject });
          worker?.postMessage({
            type: "predict",
            payload: { requestId, frames, mirrored },
          });
        });
      }

      return new Promise((resolve, reject) => {
        pendingMap.set(requestId, { resolve, reject });
        const outcome = inlineQueue.enqueue({ requestId, frames, mirrored });
        if (outcome.droppedItem) {
          droppedFrames = outcome.droppedCount;
          const droppedResolver = pendingMap.get(outcome.droppedItem.requestId);
          pendingMap.delete(outcome.droppedItem.requestId);
          droppedResolver?.resolve(null);
        }
        queueMicrotask(() => {
          void settleInlineNext();
        });
      });
    },

    getStats() {
      return {
        droppedFrames,
        mode,
        modelVersion: manifest.version,
      };
    },

    dispose() {
      inlineQueue.clear();
      for (const [, pending] of pendingMap) {
        pending.resolve(null);
      }
      pendingMap.clear();
      if (worker) {
        worker.postMessage({ type: "dispose" });
        worker.terminate();
        worker = null;
      }
    },
  };
}

