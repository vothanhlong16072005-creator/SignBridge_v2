import type { ModelManifest } from "@signbridge/ml-contract";
import { modelManifestSchema } from "@signbridge/ml-contract";
import { OnnxInferenceEngine } from "@/lib/inference/onnx-engine";
import type { HolisticFrame } from "@/lib/inference/types";

export interface LiveAiFrameResult {
  handsDetected: number;
  topLabel: string | null;
  confidence: number;
  top3: Array<{ gloss: string; confidence: number }>;
  modelVersion: string;
  handTrackerReady: boolean;
  onnxReady: boolean;
}

export const SIGNDETECT28_LABELS = [
  "and", "at", "book", "buy", "coffee", "drink", "food",
  "friend", "game", "go", "he", "home", "i", "like",
  "market", "morning", "movie", "play", "read", "school",
  "study", "today", "tomorrow", "watch", "water", "we", "with", "you",
] as const;

const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

type LandmarkTuple = [number, number, number];

function emptyHolisticFrame(): LandmarkTuple[] {
  return Array.from({ length: 543 }, (): LandmarkTuple => [0, 0, 0]);
}

function drawHandsOverlay(
  canvas: HTMLCanvasElement,
  hands: ReadonlyArray<ReadonlyArray<{ x: number; y: number }>>,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  if (hands.length === 0) return;

  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#38BDF8";
  ctx.fillStyle = "#0284C7";

  for (const hand of hands) {
    for (const [startIdx, endIdx] of HAND_CONNECTIONS) {
      const a = hand[startIdx];
      const b = hand[endIdx];
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo((1 - a.x) * w, a.y * h);
      ctx.lineTo((1 - b.x) * w, b.y * h);
      ctx.stroke();
    }
    for (const pt of hand) {
      ctx.beginPath();
      ctx.arc((1 - pt.x) * w, pt.y * h, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.strokeStyle = "#38BDF8";
      ctx.lineWidth = 2.5;
    }
  }
}

export class LiveAslTranslator {
  private onnxEngine: OnnxInferenceEngine | null = null;
  private handLandmarker: {
    detectForVideo: (
      video: HTMLVideoElement,
      timestampMs: number,
    ) => {
      landmarks?: Array<Array<{ x: number; y: number; z: number }>>;
      handedness?: Array<Array<{ categoryName?: string }>>;
    };
    close: () => void;
  } | null = null;
  private manifest: ModelManifest | null = null;
  private labels: readonly string[] = SIGNDETECT28_LABELS;
  private frameBuffer: HolisticFrame[] = [];
  private onnxReady = false;
  private handTrackerReady = false;
  private frameCounter = 0;

  async init(): Promise<{ onnxReady: boolean; handTrackerReady: boolean; modelVersion: string }> {
    try {
      const [manifestRes, labelsRes] = await Promise.all([
        fetch("/models/signdetect28/manifest-onnx.json"),
        fetch("/models/signdetect28/labels.json"),
      ]);
      if (manifestRes.ok && labelsRes.ok) {
        const parsedManifest = modelManifestSchema.parse(await manifestRes.json());
        const parsedLabels = (await labelsRes.json()) as string[];
        this.manifest = parsedManifest;
        this.labels = parsedLabels;

        const engine = new OnnxInferenceEngine(parsedManifest, parsedLabels);
        await engine.load("/models/signdetect28/practice.onnx");
        this.onnxEngine = engine;
        this.onnxReady = true;
      }
    } catch {
      this.onnxReady = false;
    }

    try {
      const visionModule = await import("@mediapipe/tasks-vision");
      const fileset = await visionModule.FilesetResolver.forVisionTasks(
        "/mediapipe/wasm",
      );
      this.handLandmarker = await visionModule.HandLandmarker.createFromOptions(
        fileset,
        {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
          },
          runningMode: "VIDEO",
          numHands: 2,
          minHandDetectionConfidence: 0.45,
          minHandPresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
        },
      );
      this.handTrackerReady = true;
    } catch {
      this.handTrackerReady = false;
    }

    return {
      onnxReady: this.onnxReady,
      handTrackerReady: this.handTrackerReady,
      modelVersion: this.manifest?.version ?? "asl-practice-signdetect28-1",
    };
  }

  async processVideoFrame(
    video: HTMLVideoElement,
    canvas: HTMLCanvasElement | null,
    timestampMs: number,
  ): Promise<LiveAiFrameResult> {
    const modelVersion = this.manifest?.version ?? "asl-practice-signdetect28-1";
    if (!this.handLandmarker || video.readyState < 2) {
      return {
        handsDetected: 0,
        topLabel: null,
        confidence: 0,
        top3: [],
        modelVersion,
        handTrackerReady: this.handTrackerReady,
        onnxReady: this.onnxReady,
      };
    }

    const result = this.handLandmarker.detectForVideo(video, timestampMs);
    const detectedHands = result.landmarks ?? [];
    const handedness = result.handedness ?? [];

    if (canvas) {
      if (canvas.width !== (video.videoWidth || 640)) {
        canvas.width = video.videoWidth || 640;
      }
      if (canvas.height !== (video.videoHeight || 480)) {
        canvas.height = video.videoHeight || 480;
      }
      drawHandsOverlay(canvas, detectedHands);
    }

    const frame = emptyHolisticFrame();
    if (detectedHands.length > 0) {
      // Provide stable upper-torso shoulder anchors so relative normalization works
      frame[11] = [0.65, 0.72, 0];
      frame[12] = [0.35, 0.72, 0];

      detectedHands.forEach((landmarks, idx) => {
        const label = handedness[idx]?.[0]?.categoryName?.toLowerCase() ?? "";
        const isLeft = label === "left" || (label === "" && idx === 0);
        const startOffset = isLeft ? 501 : 522;
        for (let i = 0; i < Math.min(21, landmarks.length); i++) {
          const pt = landmarks[i];
          if (pt) {
            frame[startOffset + i] = [pt.x, pt.y, pt.z];
          }
        }
      });

      this.frameBuffer.push(frame);
      if (this.frameBuffer.length > 30) {
        this.frameBuffer.shift();
      }
    }

    this.frameCounter += 1;

    if (
      !this.onnxEngine ||
      !this.onnxReady ||
      detectedHands.length === 0 ||
      this.frameBuffer.length < 12 ||
      this.frameCounter % 6 !== 0
    ) {
      return {
        handsDetected: detectedHands.length,
        topLabel: null,
        confidence: 0,
        top3: [],
        modelVersion,
        handTrackerReady: this.handTrackerReady,
        onnxReady: this.onnxReady,
      };
    }

    const paddedWindow =
      this.frameBuffer.length >= 30
        ? this.frameBuffer.slice(-30)
        : [
            ...this.frameBuffer,
            ...Array.from(
              { length: 30 - this.frameBuffer.length },
              () => this.frameBuffer[this.frameBuffer.length - 1] ?? emptyHolisticFrame(),
            ),
          ];

    const prediction = await this.onnxEngine.predict(paddedWindow, true);
    const sorted = prediction.probabilities
      .map((prob, idx) => ({
        gloss: this.labels[idx] ?? `class-${idx}`,
        confidence: prob,
      }))
      .sort((a, b) => b.confidence - a.confidence)
      .slice(0, 3);

    return {
      handsDetected: detectedHands.length,
      topLabel: prediction.insufficientSignal ? null : prediction.label,
      confidence: prediction.confidence,
      top3: sorted,
      modelVersion,
      handTrackerReady: this.handTrackerReady,
      onnxReady: this.onnxReady,
    };
  }

  async predictNow(): Promise<{ gloss: string; confidence: number } | null> {
    if (!this.onnxEngine || !this.onnxReady || this.frameBuffer.length === 0) {
      return null;
    }
    const padded =
      this.frameBuffer.length >= 30
        ? this.frameBuffer.slice(-30)
        : [
            ...this.frameBuffer,
            ...Array.from(
              { length: 30 - this.frameBuffer.length },
              () => this.frameBuffer[this.frameBuffer.length - 1] ?? emptyHolisticFrame(),
            ),
          ];
    const prediction = await this.onnxEngine.predict(padded, true);
    if (prediction.insufficientSignal) return null;
    return { gloss: prediction.label, confidence: prediction.confidence };
  }

  async dispose(): Promise<void> {
    if (this.handLandmarker) {
      this.handLandmarker.close();
      this.handLandmarker = null;
    }
    if (this.onnxEngine) {
      await this.onnxEngine.dispose();
      this.onnxEngine = null;
    }
    this.frameBuffer = [];
  }
}
