"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  RotateCcw,
  Square,
  Video,
} from "lucide-react";
import pilotGolden from "@signbridge/ml-contract/fixtures/pilot-golden.json";
import { assessFrameLuminance, evaluateHandSafeZone } from "@signbridge/landmark-core";
import { useApi } from "@/components/providers/ApiProvider";
import { SignVideoPlayer } from "@/components/video/SignVideoPlayer";
import {
  expandSparseFrame,
  PILOT_MANIFEST,
} from "@/lib/inference/golden-runner";
import type { HolisticFrame } from "@/lib/inference/types";
import {
  createEdgeInferenceClient,
  type EdgeInferenceClient,
} from "@/lib/inference/worker-client";
import {
  formatRecordingTimer,
  INITIAL_PRACTICE_STATE,
  practiceReducer,
  stopMediaStreamTracks,
} from "@/components/practice/state-machine";
import { createUuidV4 } from "@/lib/utils/uuid";

export interface PracticeCameraPanelProps {
  signId: string;
  targetGloss: string;
  targetMeaningVi: string;
  lessonId?: string | null;
  lessonRevision?: number | null;
  assisted?: boolean;
  onContinueAfterMatch?: () => void;
  onContinueWithoutCamera?: () => void;
  requestStream?: () => Promise<MediaStream>;
  inferenceClientFactory?: () => EdgeInferenceClient;
  captureFramesProvider?: () => readonly HolisticFrame[];
  luminanceSamplesProvider?: () => readonly number[];
}

function defaultCaptureFrames(): readonly HolisticFrame[] {
  // In Wave 1 fixture mode, build a valid holistic sequence matching manifest
  // without capturing or persisting raw camera pixels outside the browser.
  const sparseFrames = pilotGolden.frames as unknown as ReadonlyArray<
    readonly (readonly [number, readonly [number, number, number]])[]
  >;
  return sparseFrames.map(expandSparseFrame);
}

export function PracticeCameraPanel({
  signId,
  targetGloss,
  targetMeaningVi,
  lessonId = null,
  lessonRevision = null,
  assisted = false,
  onContinueAfterMatch,
  onContinueWithoutCamera,
  requestStream,
  inferenceClientFactory,
  captureFramesProvider,
  luminanceSamplesProvider,
}: PracticeCameraPanelProps) {
  const { client } = useApi();
  const [state, dispatch] = useReducer(
    practiceReducer,
    INITIAL_PRACTICE_STATE,
  );
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [isRequesting, setIsRequesting] = useState(false);

  const cameraHud = useMemo(() => {
    if (
      state.status !== "ready" &&
      state.status !== "preview" &&
      state.status !== "recording" &&
      state.status !== "processing"
    ) {
      return null;
    }
    const luminance = assessFrameLuminance(
      luminanceSamplesProvider ? luminanceSamplesProvider() : [128],
    );
    if (luminance.status === "too_dark") {
      return {
        tone: "warning" as const,
        text: "Ánh sáng hơi tối — hãy bật thêm đèn hoặc hướng về phía sáng.",
      };
    }
    if (luminance.status === "too_bright") {
      return {
        tone: "warning" as const,
        text: "Khung hình bị chói sáng — tránh ngược sáng trực tiếp.",
      };
    }
    if (captureFramesProvider) {
      const handCheck = evaluateHandSafeZone(captureFramesProvider());
      return {
        tone: handCheck.status === "ok" ? ("ok" as const) : ("warning" as const),
        text: handCheck.messageVi,
      };
    }
    return {
      tone: "ok" as const,
      text: "Camera sẵn sàng · Đưa hai tay vào vùng giữa khung hình.",
    };
  }, [captureFramesProvider, luminanceSamplesProvider, state.status]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(true);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<number>(0);

  const inferenceClient = useMemo(
    () =>
      inferenceClientFactory?.() ??
      createEdgeInferenceClient({ maxQueueSize: 2 }),
    [inferenceClientFactory],
  );

  const releaseCamera = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    stopMediaStreamTracks(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void inferenceClient.init({ mode: "mock-inference" });
    return () => {
      mountedRef.current = false;
      releaseCamera();
      inferenceClient.dispose();
    };
  }, [inferenceClient, releaseCamera]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        releaseCamera();
        dispatch({ type: "TAB_HIDDEN" });
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [releaseCamera]);

  useEffect(() => {
    if (
      (state.status === "preview" ||
        state.status === "ready" ||
        state.status === "recording") &&
      videoRef.current &&
      streamRef.current &&
      videoRef.current.srcObject !== streamRef.current
    ) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [state.status]);

  const handleRequestCamera = async () => {
    if (isRequesting) return;
    setIsRequesting(true);
    try {
      const acquire =
        requestStream ??
        (() => {
          if (
            typeof navigator === "undefined" ||
            !navigator.mediaDevices ||
            typeof navigator.mediaDevices.getUserMedia !== "function"
          ) {
            return Promise.reject(
              new Error("Trình duyệt không hỗ trợ truy cập camera."),
            );
          }
          return navigator.mediaDevices.getUserMedia({
            video: { facingMode: "user" },
            audio: false,
          });
        });

      const stream = await acquire();
      if (!mountedRef.current) {
        stopMediaStreamTracks(stream);
        return;
      }
      streamRef.current = stream;
      dispatch({ type: "REQUEST_GRANTED" });
      dispatch({ type: "STREAM_READY" });
    } catch {
      dispatch({
        type: "REQUEST_DENIED",
        reason:
          "Trình duyệt đã từ chối quyền camera hoặc chưa tìm thấy thiết bị webcam.",
      });
    } finally {
      if (mountedRef.current) {
        setIsRequesting(false);
      }
    }
  };

  const handleStartRecording = () => {
    startedAtRef.current = Date.now();
    dispatch({ type: "START_RECORDING" });
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      dispatch({
        type: "TICK_RECORDING",
        elapsedMs: Date.now() - startedAtRef.current,
      });
    }, 250);
  };

  const handleCancelRecording = () => {
    releaseCamera();
    dispatch({ type: "CANCEL_RECORDING" });
  };

  const handleStopAndEvaluate = async () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    dispatch({ type: "STOP_RECORDING" });

    try {
      const frames = captureFramesProvider
        ? captureFramesProvider()
        : defaultCaptureFrames();
      const prediction = await inferenceClient.predict(frames, true);

      if (!mountedRef.current) return;

      if (!prediction || prediction.insufficientSignal) {
        await client
          .attempt({
            attempt_id: createUuidV4(),
            sign_id: signId,
            lesson_id: lessonId,
            lesson_revision: lessonRevision,
            skill: "expressive",
            outcome: "insufficient_signal",
            occurred_at: new Date().toISOString(),
            assisted,
            model_version: PILOT_MANIFEST.version,
          })
          .catch(() => null);

        dispatch({
          type: "RESULT_INSUFFICIENT_SIGNAL",
          reason: "Chưa thấy đủ hai tay. Lùi máy một chút rồi thử lại.",
        });
        return;
      }

      const normalizedTarget = targetGloss.trim().toLowerCase();
      const normalizedPred = prediction.label.trim().toLowerCase();
      const isMatch =
        normalizedPred === normalizedTarget &&
        prediction.confidence >= PILOT_MANIFEST.confidence_threshold;

      await client
        .attempt({
          attempt_id: createUuidV4(),
          sign_id: signId,
          lesson_id: lessonId,
          lesson_revision: lessonRevision,
          skill: "expressive",
          outcome: isMatch ? "matched" : "incorrect",
          occurred_at: new Date().toISOString(),
          assisted,
          model_version: prediction.modelVersion,
        })
        .catch(() => null);

      if (isMatch) {
        dispatch({
          type: "RESULT_MATCHED",
          predictedLabel: prediction.label,
          confidence: prediction.confidence,
        });
      } else {
        dispatch({
          type: "RESULT_MISMATCH",
          predictedLabel: prediction.label,
          confidence: prediction.confidence,
        });
      }
    } catch {
      if (!mountedRef.current) return;
      dispatch({
        type: "RESULT_INSUFFICIENT_SIGNAL",
        reason: "Chưa thấy đủ hai tay. Lùi máy một chút rồi thử lại.",
      });
    }
  };

  const handleRetry = () => {
    if (!streamRef.current) {
      void handleRequestCamera();
      return;
    }
    dispatch({ type: "RETRY" });
  };

  return (
    <section
      aria-label={`Luyện camera cho ký hiệu ${targetGloss.toUpperCase()}`}
      className="space-y-4"
    >
      {/* Permission Prompt / Denied State */}
      {state.status === "permission_prompt" ? (
        <div className="rounded-panel border border-border bg-surface p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="rounded-input bg-canvas p-2.5 text-primary">
              <Camera className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <h3 className="text-xl font-semibold text-ink">
                Mở camera để luyện ký hiệu {targetGloss.toUpperCase()}
              </h3>
              <p className="text-sm leading-6 text-ink-muted">
                Camera dùng để nhận diện chuyển động tay trực tiếp trong trình
                duyệt. Hình ảnh không bao giờ được lưu hay gửi ra ngoài, và đèn
                camera sẽ tắt ngay khi bạn rời trang hoặc chuyển tab.
              </p>
            </div>
          </div>

          {state.interruptedNotice ? (
            <div
              role="status"
              className="mt-4 rounded-input border border-warning/30 bg-warning-bg px-4 py-3 text-sm font-medium text-warning"
            >
              {state.interruptedNotice}
            </div>
          ) : null}

          {state.deniedReason ? (
            <div
              role="alert"
              className="mt-4 rounded-input border border-error/30 bg-error-bg p-4 text-sm text-ink"
            >
              <p className="font-semibold text-error">{state.deniedReason}</p>
              <p className="mt-1 text-ink-muted">
                Bạn có thể cấp quyền camera trong biểu tượng ổ khóa trên thanh
                địa chỉ trình duyệt, hoặc tiếp tục học phần Hiểu ký hiệu mà
                không cần camera.
              </p>
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={isRequesting}
              onClick={() => void handleRequestCamera()}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-input bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors duration-state hover:bg-primary-hover disabled:opacity-60"
            >
              <Video className="h-4 w-4" aria-hidden="true" />
              <span>
                {isRequesting
                  ? "Đang mở camera…"
                  : state.deniedReason
                    ? "Thử mở lại camera"
                    : "Cho phép và mở camera"}
              </span>
            </button>

            {onContinueWithoutCamera ? (
              <button
                type="button"
                onClick={() => {
                  releaseCamera();
                  onContinueWithoutCamera();
                }}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-canvas"
              >
                <CameraOff className="h-4 w-4" aria-hidden="true" />
                <span>Tiếp tục học không cần camera</span>
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        /* Camera Preview / Recording / Result Stage */
        <div className="space-y-4">
          <div className="overflow-hidden rounded-video border-2 border-camera-surround bg-camera-surround text-surface shadow-sm">
            <div className="relative aspect-video w-full bg-camera-surround">
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                aria-label="Xem trước camera của bạn"
                className="h-full w-full -scale-x-100 object-cover"
              />

              {/* Toggleable Skeleton Overlay */}
              {showSkeleton ? (
                <svg
                  aria-label="Lớp phủ khung xương"
                  viewBox="0 0 100 100"
                  className="pointer-events-none absolute inset-0 h-full w-full opacity-75"
                >
                  <circle
                    cx="50"
                    cy="24"
                    r="8"
                    fill="none"
                    stroke="#6EE7B7"
                    strokeWidth="0.9"
                  />
                  <line
                    x1="50"
                    y1="32"
                    x2="50"
                    y2="68"
                    stroke="#6EE7B7"
                    strokeWidth="0.9"
                  />
                  <line
                    x1="34"
                    y1="44"
                    x2="66"
                    y2="44"
                    stroke="#6EE7B7"
                    strokeWidth="0.9"
                  />
                </svg>
              ) : null}

              {/* Camera Quality HUD Pill */}
              {cameraHud ? (
                <div
                  role="status"
                  aria-live="polite"
                  data-testid="camera-quality-hud"
                  className={`absolute bottom-3 left-3 right-3 rounded-input px-3 py-1.5 text-xs font-semibold ${
                    cameraHud.tone === "ok"
                      ? "bg-camera-surround/85 text-emerald-200"
                      : "bg-amber-950/90 text-amber-200"
                  }`}
                >
                  {cameraHud.text}
                </div>
              ) : null}

              {/* Recording Indicator Pill */}
              {state.status === "recording" ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="absolute left-3 top-3 inline-flex items-center gap-2 rounded-input bg-camera-surround/95 px-3 py-1.5 text-sm font-semibold text-surface"
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-500"
                  />
                  <span>Đang ghi</span>
                  <span className="font-mono">
                    {formatRecordingTimer(state.elapsedMs)}
                  </span>
                </div>
              ) : (
                <div className="absolute left-3 top-3 rounded-input bg-camera-surround/95 px-3 py-1.5 text-xs font-semibold text-surface">
                  Mục tiêu: {targetGloss.toUpperCase()} ({targetMeaningVi})
                </div>
              )}

              {/* Skeleton Toggle Button */}
              <button
                type="button"
                aria-pressed={showSkeleton}
                onClick={() => setShowSkeleton((prev) => !prev)}
                className="absolute right-3 top-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-input bg-camera-surround/95 px-3 py-1.5 text-xs font-semibold text-surface hover:bg-camera-surround"
              >
                {showSkeleton ? (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {showSkeleton ? "Tắt khung xương" : "Bật khung xương"}
                </span>
              </button>
            </div>

            {/* Camera Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface/15 bg-camera-surround px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                {(state.status === "preview" || state.status === "ready") && (
                  <button
                    type="button"
                    onClick={handleStartRecording}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Bắt đầu ghi</span>
                  </button>
                )}

                {state.status === "recording" && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleStopAndEvaluate()}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                    >
                      <Square className="h-4 w-4" aria-hidden="true" />
                      <span>Dừng và chấm</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelRecording}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-input border border-surface/30 px-4 py-2 text-sm font-semibold text-surface hover:bg-surface/10"
                    >
                      <span>Hủy lượt ghi</span>
                    </button>
                  </>
                )}

                {state.status === "processing" && (
                  <span
                    role="status"
                    className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-surface"
                  >
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Đang xử lý ký hiệu…</span>
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  releaseCamera();
                  dispatch({ type: "TAB_HIDDEN" });
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-input border border-surface/25 px-3 py-1.5 text-xs font-semibold text-surface/90 hover:bg-surface/10"
              >
                <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tắt camera</span>
              </button>
            </div>
          </div>

          {/* Alerts / Feedback placed strictly BELOW preview, never covering face or hands */}
          {state.status === "matched" ? (
            <div
              role="status"
              className="rounded-panel border border-success/30 bg-success-bg p-5 text-ink"
            >
              <div className="flex items-center gap-2 text-success">
                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h4 className="text-lg font-semibold">
                  Đã nhận ra {targetGloss.toUpperCase()} ({targetMeaningVi})
                </h4>
              </div>
              <p className="mt-1 text-sm text-ink-muted">
                Độ tin cậy: {Math.round(state.confidence * 100)}%. Làm tốt lắm!
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                {onContinueAfterMatch ? (
                  <button
                    type="button"
                    onClick={() => {
                      releaseCamera();
                      onContinueAfterMatch();
                    }}
                    className="inline-flex min-h-[44px] items-center rounded-input bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    Tiếp tục
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Thử lại</span>
                </button>
              </div>
            </div>
          ) : null}

          {state.status === "mismatch" ? (
            <div
              role="status"
              className="space-y-4 rounded-panel border border-warning/30 bg-warning-bg p-5 text-ink"
            >
              <div className="flex items-center gap-2 text-warning">
                <AlertTriangle
                  className="h-5 w-5 shrink-0"
                  aria-hidden="true"
                />
                <h4 className="text-lg font-semibold">
                  Chưa nhận ra ký hiệu
                </h4>
              </div>
              <p className="text-sm text-ink">
                Mô hình dự đoán gần nhất:{" "}
                <strong>{state.predictedLabel.toUpperCase()}</strong> (
                {Math.round(state.confidence * 100)}%). Xem lại video mẫu mục
                tiêu bên dưới rồi thử lại.
              </p>
              <SignVideoPlayer
                title={targetMeaningVi}
                gloss={targetGloss}
                meaningVi={targetMeaningVi}
              />
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Thử lại</span>
              </button>
            </div>
          ) : null}

          {state.status === "insufficient_signal" ? (
            <div
              role="status"
              className="rounded-panel border border-warning/30 bg-warning-bg p-5 text-ink"
            >
              <div className="flex items-center gap-2 text-warning">
                <AlertTriangle
                  className="h-5 w-5 shrink-0"
                  aria-hidden="true"
                />
                <h4 className="text-lg font-semibold">
                  {state.reason}
                </h4>
              </div>
              <p className="mt-1 text-sm text-ink-muted">
                Lượt thiếu tín hiệu không trừ tiến độ học của bạn.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Thử lại</span>
                </button>
                {onContinueWithoutCamera ? (
                  <button
                    type="button"
                    onClick={() => {
                      releaseCamera();
                      onContinueWithoutCamera();
                    }}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
                  >
                    <span>Hoàn tất không cần camera</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}

