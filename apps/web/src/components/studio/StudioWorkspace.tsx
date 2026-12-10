"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Edit3,
  Loader2,
  Pause,
  Plus,
  Sparkles,
  Trash2,
  Video,
  Volume2,
} from "lucide-react";
import { ApiError, contracts } from "@signbridge/api-sdk";
import pilotGolden from "@signbridge/ml-contract/fixtures/pilot-golden.json";
import { useApi } from "@/components/providers/ApiProvider";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { PageBanner } from "@/components/ui/PageBanner";
import { StudioFilmIcon } from "@/components/ui/SignBridgeIcons";
import { expandSparseFrame } from "@/lib/inference/golden-runner";
import type { HolisticFrame } from "@/lib/inference/types";
import {
  createEdgeInferenceClient,
  type EdgeInferenceClient,
} from "@/lib/inference/worker-client";
import {
  LiveAslTranslator,
  SIGNDETECT28_LABELS,
  type LiveAiFrameResult,
} from "@/lib/inference/live-mediapipe-onnx";
import { stopMediaStreamTracks } from "@/components/practice/state-machine";
import {
  clearAllTokens,
  commitProvisionalNow,
  DEFAULT_STABILIZER_CONFIG,
  editToken,
  INITIAL_TOKEN_STABILIZER_STATE,
  insertToken,
  observePauseOrNoHands,
  observePrediction,
  removeToken,
  type StabilizerConfig,
  type TokenStabilizerState,
} from "@/components/studio/token-stabilizer";
import { TextToSignPanel } from "@/components/studio/TextToSignPanel";

type StudioMode = "sign-to-sentence" | "text-to-sign";
type CameraStatus = "idle" | "ready" | "capturing";

type ComposeStatus =
  | { state: "idle" }
  | { state: "loading" }
  | {
      state: "ok";
      requestId: string;
      sentence: string;
      tokens: string[];
      confirmedForSpeech: boolean;
      ttsMessage: string | null;
    }
  | {
      state: "fallback";
      reason: string;
      tokens: string[];
    };

export interface StudioWorkspaceProps {
  requestStream?: () => Promise<MediaStream>;
  inferenceClientFactory?: () => EdgeInferenceClient;
  captureFramesProvider?: () => readonly HolisticFrame[];
  capturePredictionProvider?: () => Promise<{
    gloss: string;
    confidence: number;
  } | null>;
  captureHolistic543Provider?: () => [number, number, number][][];
  pauseThresholdMs?: number;
  releaseWindowMs?: number;
}

function defaultFrames(): readonly HolisticFrame[] {
  const sparseFrames = pilotGolden.frames as unknown as ReadonlyArray<
    readonly (readonly [number, readonly [number, number, number]])[]
  >;
  return sparseFrames.map(expandSparseFrame);
}

function defaultHolistic543Frames(): [number, number, number][][] {
  const sparseFrames = pilotGolden.frames as unknown as ReadonlyArray<
    readonly (readonly [number, readonly [number, number, number]])[]
  >;
  return sparseFrames.map((sparse) => {
    const dense = Array.from({ length: contracts.REVERSE_SEARCH_LANDMARKS_PER_FRAME }, (): [number, number, number] => [0, 0, 0]);
    for (const [index, point] of sparse) {
      if (index >= 0 && index < dense.length) {
        dense[index] = [point[0], point[1], point[2]];
      }
    }
    return dense;
  });
}

export function StudioWorkspace({
  requestStream,
  inferenceClientFactory,
  captureFramesProvider,
  capturePredictionProvider,
  captureHolistic543Provider,
  pauseThresholdMs = DEFAULT_STABILIZER_CONFIG.pauseThresholdMs,
  releaseWindowMs = DEFAULT_STABILIZER_CONFIG.releaseWindowMs,
}: StudioWorkspaceProps = {}) {
  const { client } = useApi();
  const { locale: prefLocale, t } = usePreferences();
  const isEn = prefLocale === "en";

  const [mode, setMode] = useState<StudioMode>("sign-to-sentence");
  const [cameraStatus, setCameraStatus] = useState<CameraStatus>("idle");
  const [requestingCamera, setRequestingCamera] = useState(false);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);
  const [cameraDenied, setCameraDenied] = useState<string | null>(null);

  const [stabilizer, setStabilizer] = useState<TokenStabilizerState>(
    INITIAL_TOKEN_STABILIZER_STATE,
  );
  const [manualGloss, setManualGloss] = useState("");
  const [manualInsertPos, setManualInsertPos] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");

  const [locale, setLocale] = useState<"vi" | "en">(() => prefLocale);
  const [preserveNegation, setPreserveNegation] = useState(true);
  const [composeState, setComposeState] = useState<ComposeStatus>({
    state: "idle",
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const liveTranslatorRef = useRef<LiveAslTranslator | null>(null);
  const mountedRef = useRef(true);

  const isMockedTestHarness = Boolean(
    capturePredictionProvider || captureFramesProvider || inferenceClientFactory,
  );
  const [autoLiveAi, setAutoLiveAi] = useState(true);
  const [showSupportedAiSigns, setShowSupportedAiSigns] = useState(false);
  const [liveAiInfo, setLiveAiInfo] = useState<LiveAiFrameResult>({
    handsDetected: 0,
    topLabel: null,
    confidence: 0,
    top3: [],
    modelVersion: "asl-practice-signdetect28-1",
    handTrackerReady: false,
    onnxReady: false,
  });

  const stabilizerConfig = useMemo<StabilizerConfig>(
    () => ({
      pauseThresholdMs,
      releaseWindowMs,
      maxTokens: DEFAULT_STABILIZER_CONFIG.maxTokens,
    }),
    [pauseThresholdMs, releaseWindowMs],
  );

  const inferenceClient = useMemo(
    () =>
      inferenceClientFactory?.() ??
      createEdgeInferenceClient({ maxQueueSize: 2 }),
    [inferenceClientFactory],
  );

  const releaseCamera = useCallback((notice?: string) => {
    stopMediaStreamTracks(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (liveTranslatorRef.current) {
      void liveTranslatorRef.current.dispose();
      liveTranslatorRef.current = null;
    }
    if (canvasRef.current && !isMockedTestHarness) {
      try {
        const ctx = canvasRef.current.getContext("2d");
        ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      } catch {
        // Ignore canvas context unavailable errors in headless jsdom
      }
    }
    setCameraStatus("idle");
    if (notice) {
      setCameraNotice(notice);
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
        releaseCamera("Camera Studio đã tự động tắt khi bạn chuyển tab.");
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [releaseCamera]);

  useEffect(() => {
    if (
      cameraStatus !== "idle" &&
      videoRef.current &&
      streamRef.current &&
      videoRef.current.srcObject !== streamRef.current
    ) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraStatus]);

  useEffect(() => {
    if (cameraStatus === "idle") return;
    const interval = setInterval(() => {
      setStabilizer((prev) =>
        observePauseOrNoHands(prev, Date.now(), stabilizerConfig),
      );
    }, 150);
    return () => clearInterval(interval);
  }, [cameraStatus, stabilizerConfig]);

  useEffect(() => {
    if (cameraStatus === "idle" || isMockedTestHarness) return;
    let cancelled = false;
    let rafId: number | null = null;
    const translator = new LiveAslTranslator();
    liveTranslatorRef.current = translator;

    void translator.init().then((status) => {
      if (cancelled) return;
      setLiveAiInfo((prev) => ({
        ...prev,
        onnxReady: status.onnxReady,
        handTrackerReady: status.handTrackerReady,
        modelVersion: status.modelVersion,
      }));

      const tick = async () => {
        if (cancelled) return;
        if (videoRef.current && videoRef.current.readyState >= 2) {
          const frameRes = await translator.processVideoFrame(
            videoRef.current,
            canvasRef.current,
            performance.now(),
          );
          if (!cancelled) {
            setLiveAiInfo(frameRes);
            if (autoLiveAi && frameRes.topLabel && frameRes.confidence >= 0.72) {
              setStabilizer((prev) =>
                observePrediction(
                  prev,
                  {
                    gloss: frameRes.topLabel!,
                    confidence: frameRes.confidence,
                    timestampMs: Date.now(),
                  },
                  stabilizerConfig,
                ),
              );
            }
          }
        }
        if (!cancelled) {
          rafId = requestAnimationFrame(() => {
            void tick();
          });
        }
      };

      rafId = requestAnimationFrame(() => {
        void tick();
      });
    });

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      void translator.dispose();
      if (liveTranslatorRef.current === translator) {
        liveTranslatorRef.current = null;
      }
    };
  }, [autoLiveAi, cameraStatus, isMockedTestHarness, stabilizerConfig]);

  const handleSwitchMode = (nextMode: StudioMode) => {
    if (nextMode !== "sign-to-sentence" && streamRef.current) {
      releaseCamera("Đã tắt camera khi chuyển sang chế độ Văn bản → Video.");
    }
    setMode(nextMode);
  };

  const handleOpenCamera = async () => {
    if (requestingCamera) return;
    setRequestingCamera(true);
    setCameraDenied(null);
    setCameraNotice(null);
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
      setCameraStatus("ready");
    } catch {
      if (!mountedRef.current) return;
      setCameraDenied(
        "Không thể mở camera. Bạn vẫn có thể nhập và sửa chuỗi token thủ công ở bảng bên.",
      );
    } finally {
      if (mountedRef.current) {
        setRequestingCamera(false);
      }
    }
  };

  const handleCaptureSignToken = async () => {
    if (cameraStatus !== "ready") return;
    setCameraStatus("capturing");
    try {
      let result: { gloss: string; confidence: number } | null = null;
      if (capturePredictionProvider) {
        result = await capturePredictionProvider();
      } else if (liveTranslatorRef.current) {
        result = await liveTranslatorRef.current.predictNow();
      }
      if (!result && !capturePredictionProvider) {
        const frames = captureFramesProvider
          ? captureFramesProvider()
          : defaultFrames();
        const prediction = await inferenceClient.predict(frames, true);
        if (prediction && !prediction.insufficientSignal) {
          result = {
            gloss: prediction.label,
            confidence: prediction.confidence,
          };
        }
      }

      if (!mountedRef.current) return;
      if (result) {
        const now = Date.now();
        setStabilizer((prev) =>
          observePrediction(
            prev,
            {
              gloss: result.gloss,
              confidence: result.confidence,
              timestampMs: now,
            },
            stabilizerConfig,
          ),
        );
      } else {
        setCameraNotice(
          "Chưa thấy rõ ký hiệu trong lượt vừa rồi. Thử ký lại hoặc thêm token thủ công.",
        );
      }
    } finally {
      if (mountedRef.current && streamRef.current) {
        setCameraStatus("ready");
      }
    }
  };

  const handleCaptureFingerspelling = async () => {
    if (cameraStatus !== "ready") return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setCameraNotice(
        "Cần kết nối mạng để đánh vần bằng mô hình server. Bạn vẫn có thể thêm token FS: thủ công.",
      );
      return;
    }
    setCameraStatus("capturing");
    try {
      const landmarks = captureHolistic543Provider
        ? captureHolistic543Provider()
        : defaultHolistic543Frames();
      const result = await client.fingerspelling({
        model_version: contracts.SPELLING_MODEL_VERSION,
        schema_version: contracts.REVERSE_SEARCH_SCHEMA_VERSION,
        landmarks,
      });
      if (!mountedRef.current) return;
      if (result.status === "matched" && result.text.trim()) {
        const fsToken = `FS:${result.text.trim().toUpperCase()}`;
        setStabilizer((prev) => ({
          ...insertToken(prev, fsToken, undefined, stabilizerConfig),
          provisional: null,
        }));
        setCameraNotice(
          `Đã nhận dạng đánh vần ${fsToken} (${Math.round(result.confidence * 100)}%).`,
        );
      } else {
        setCameraNotice(
          "Chưa đủ tín hiệu bàn tay để giải mã chữ cái. Thử đánh vần chậm lại hoặc nhập FS: thủ công.",
        );
      }
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiError && err.code === "CONSENT_REQUIRED") {
        setCameraNotice(
          "Cần bật quyền gửi tọa độ landmark trong Từ điển tra ngược hoặc Hồ sơ để dùng đánh vần CTC.",
        );
      } else {
        setCameraNotice(
          "Không thể kết nối dịch vụ đánh vần lúc này. Bạn vẫn có thể nhập FS: thủ công.",
        );
      }
    } finally {
      if (mountedRef.current && streamRef.current) {
        setCameraStatus("ready");
      }
    }
  };

  const handleCommitPauseNow = () => {
    setStabilizer((prev) =>
      commitProvisionalNow(prev, Date.now(), stabilizerConfig),
    );
  };

  const handleReleaseHandsWindow = () => {
    const now = Date.now();
    setStabilizer((prev) =>
      observePauseOrNoHands(
        prev,
        now + stabilizerConfig.releaseWindowMs + 100,
        stabilizerConfig,
      ),
    );
  };

  const handleAddManualToken = (e: FormEvent) => {
    e.preventDefault();
    if (!manualGloss.trim()) return;
    const parsedIndex =
      manualInsertPos.trim() === "" ? undefined : Number(manualInsertPos);
    setStabilizer((prev) =>
      insertToken(
        prev,
        manualGloss,
        Number.isInteger(parsedIndex) ? parsedIndex : undefined,
        stabilizerConfig,
      ),
    );
    setManualGloss("");
    setManualInsertPos("");
  };

  const handleSaveEditedToken = (id: string) => {
    setStabilizer((prev) => editToken(prev, id, editingValue));
    setEditingId(null);
    setEditingValue("");
  };

  const handleComposeSentence = async () => {
    const rawTokens = stabilizer.committed.map((t) => t.gloss);
    if (rawTokens.length === 0) return;

    setComposeState({ state: "loading" });
    try {
      const res = await client.studioCompose({
        tokens: rawTokens.slice(0, 64),
        locale,
        preserve_negation: preserveNegation,
      });

      if (!mountedRef.current) return;
      if (res.status === "ok" && res.sentence) {
        setComposeState({
          state: "ok",
          requestId: res.request_id,
          sentence: res.sentence,
          tokens: res.tokens,
          confirmedForSpeech: false,
          ttsMessage: null,
        });
      } else {
        setComposeState({
          state: "fallback",
          reason:
            res.fallback_reason ??
            "Dịch vụ gợi ý câu đang dùng chế độ dự phòng. Bạn vẫn có thể sửa trực tiếp dải token gốc.",
          tokens: res.tokens.length > 0 ? res.tokens : rawTokens,
        });
      }
    } catch {
      if (!mountedRef.current) return;
      setComposeState({
        state: "fallback",
        reason:
          "Không kết nối được dịch vụ gợi ý câu (timeout hoặc mất mạng). Dải token gốc của bạn vẫn được giữ nguyên để sửa thủ công.",
        tokens: rawTokens,
      });
    }
  };

  const handleSpeakConfirmedSentence = () => {
    if (composeState.state !== "ok" || !composeState.confirmedForSpeech) return;
    if (
      typeof window === "undefined" ||
      !("speechSynthesis" in window) ||
      typeof window.speechSynthesis?.speak !== "function" ||
      typeof SpeechSynthesisUtterance === "undefined"
    ) {
      setComposeState((prev) =>
        prev.state === "ok"
          ? {
              ...prev,
              ttsMessage:
                "Trình duyệt hiện tại không hỗ trợ đọc thành tiếng (TTS). Câu đã xác nhận vẫn hiển thị rõ trên màn hình.",
            }
          : prev,
      );
      return;
    }

    const utterance = new SpeechSynthesisUtterance(composeState.sentence);
    utterance.lang = locale === "vi" ? "vi-VN" : "en-US";
    window.speechSynthesis.speak(utterance);
    setComposeState((prev) =>
      prev.state === "ok"
        ? { ...prev, ttsMessage: "Đã phát âm câu đã xác nhận." }
        : prev,
    );
  };

  return (
    <div className="space-y-6">
      <PageBanner
        kicker={t.banners.studio.kicker}
        title={t.banners.studio.title}
        subtitle={t.banners.studio.subtitle}
        icon={<StudioFilmIcon className="h-4 w-4" />}
      />

      {/* On-Device AI Engine Status Bar */}
      <div className="rounded-panel border border-border bg-surface p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success-bg px-3 py-1 text-xs font-bold text-success">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>AI Model: {liveAiInfo.modelVersion}</span>
            </span>
            <span className="text-xs font-medium text-ink-muted">
              ONNX WebAssembly · MediaPipe 21-Point Hand Landmarks · 28 ASL Glosses
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
              <input
                type="checkbox"
                checked={autoLiveAi}
                onChange={(e) => setAutoLiveAi(e.target.checked)}
                className="h-4 w-4 accent-primary"
              />
              <span>Auto Live Translate</span>
            </label>
            <button
              type="button"
              onClick={() => setShowSupportedAiSigns((prev) => !prev)}
              className="rounded-full border border-border-strong bg-canvas px-3 py-1 text-xs font-semibold text-ink hover:bg-surface"
            >
              {showSupportedAiSigns
                ? isEn
                  ? "Hide 28 AI Signs"
                  : "Ẩn 28 từ AI"
                : isEn
                  ? "Show 28 AI Signs"
                  : "Xem 28 từ AI nhận diện"}
            </button>
          </div>
        </div>
        {showSupportedAiSigns ? (
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border pt-3">
            {SIGNDETECT28_LABELS.map((gloss) => (
              <span
                key={gloss}
                className="rounded-full border border-border bg-canvas px-2.5 py-0.5 text-xs font-semibold text-ink"
              >
                {gloss.toUpperCase()}
              </span>
            ))}
          </div>
        ) : null}
      </div>

      {/* Mode Switch Tabs */}
      <div
        role="tablist"
        aria-label="Chế độ Studio"
        className="inline-flex flex-wrap gap-2 rounded-panel border border-border bg-surface p-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "sign-to-sentence"}
          onClick={() => handleSwitchMode("sign-to-sentence")}
          className={`min-h-[44px] rounded-input px-4 py-2 text-sm font-semibold transition-colors duration-state ${
            mode === "sign-to-sentence"
              ? "bg-primary text-primary-foreground"
              : "text-ink-muted hover:bg-canvas hover:text-ink"
          }`}
        >
          <span>
            {isEn ? "Sign → Sentence (AI)" : "Ký hiệu → Câu"}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "text-to-sign"}
          onClick={() => handleSwitchMode("text-to-sign")}
          className={`min-h-[44px] rounded-input px-4 py-2 text-sm font-semibold transition-colors duration-state ${
            mode === "text-to-sign"
              ? "bg-primary text-primary-foreground"
              : "text-ink-muted hover:bg-canvas hover:text-ink"
          }`}
        >
          <span>{isEn ? "Text → Sign Video" : "Văn bản → Video"}</span>
        </button>
      </div>

      {mode === "text-to-sign" ? (
        <TextToSignPanel />
      ) : (
        <div
          data-testid="studio-sign-layout"
          className="grid gap-6 lg:grid-cols-12"
        >
          {/* Left Column (Desktop): Camera & Provisional Token Controls */}
          <section
            aria-label="Camera nhận diện ký hiệu Studio"
            className="space-y-4 lg:col-span-7"
          >
            {cameraStatus === "idle" ? (
              <div className="rounded-panel border border-border bg-surface p-6 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="rounded-input bg-canvas p-2.5 text-primary">
                    <Camera className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-xl font-semibold text-ink">
                      Mở camera để ghi chuỗi ký hiệu
                    </h2>
                    <p className="text-sm leading-6 text-ink-muted">
                      Ký từng từ trước camera để tạo token tạm, nghỉ tay{" "}
                      {Math.round(pauseThresholdMs / 100) / 10} giây để chốt
                      token, hoặc nhập trực tiếp token ở bảng bên phải. Camera
                      sẽ tự tắt khi bạn rời trang hoặc chuyển tab.
                    </p>
                  </div>
                </div>

                {cameraDenied ? (
                  <div
                    role="alert"
                    className="mt-4 rounded-input border border-error/30 bg-error-bg px-4 py-3 text-sm font-medium text-error"
                  >
                    {cameraDenied}
                  </div>
                ) : null}

                <button
                  type="button"
                  disabled={requestingCamera}
                  onClick={() => void handleOpenCamera()}
                  className="mt-5 inline-flex min-h-[48px] items-center gap-2 rounded-input bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                >
                  <Video className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {requestingCamera ? "Đang mở camera…" : "Mở camera Studio"}
                  </span>
                </button>
              </div>
            ) : (
              <div className="overflow-hidden rounded-video border-2 border-camera-surround bg-camera-surround text-surface shadow-sm">
                <div className="relative aspect-video w-full bg-camera-surround">
                  <video
                    ref={videoRef}
                    autoPlay
                    muted
                    playsInline
                    aria-label="Xem trước camera Studio"
                    className="h-full w-full -scale-x-100 object-cover"
                  />
                  <canvas
                    ref={canvasRef}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 h-full w-full"
                  />

                  <div className="absolute left-3 top-3 flex items-center gap-2 rounded-input bg-camera-surround/95 px-3 py-1.5 text-xs font-semibold text-surface">
                    <span>
                      {cameraStatus === "capturing"
                        ? "Đang nhận diện ký hiệu…"
                        : liveAiInfo.handTrackerReady
                          ? `MediaPipe + ONNX (${liveAiInfo.handsDetected} tay)`
                          : "Camera Studio sẵn sàng"}
                    </span>
                  </div>

                  {liveAiInfo.top3.length > 0 ? (
                    <div className="absolute bottom-3 left-3 right-3 flex flex-wrap gap-2 rounded-input bg-camera-surround/90 p-2.5 text-xs text-surface">
                      {liveAiInfo.top3.map((cand) => (
                        <span
                          key={cand.gloss}
                          className="rounded-full bg-primary/80 px-2.5 py-1 font-bold"
                        >
                          {cand.gloss.toUpperCase()} · {Math.round(cand.confidence * 100)}%
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface/15 bg-camera-surround px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={cameraStatus === "capturing"}
                      onClick={() => void handleCaptureSignToken()}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
                    >
                      <Camera className="h-4 w-4" aria-hidden="true" />
                      <span>Nhận 1 ký hiệu</span>
                    </button>

                    <button
                      type="button"
                      disabled={cameraStatus === "capturing"}
                      onClick={() => void handleCaptureFingerspelling()}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-input border border-surface/35 px-3 py-2 text-sm font-semibold text-surface hover:bg-surface/10 disabled:opacity-60"
                    >
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span>Đánh vần (FS:)</span>
                    </button>

                    {stabilizer.provisional ? (
                      <button
                        type="button"
                        onClick={handleCommitPauseNow}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-input border border-surface/35 px-3 py-2 text-sm font-semibold text-surface hover:bg-surface/10"
                      >
                        <Pause className="h-4 w-4" aria-hidden="true" />
                        <span>Chốt token tạm</span>
                      </button>
                    ) : null}

                    {stabilizer.lastCommittedGloss &&
                    !stabilizer.releaseReadyForRepeat ? (
                      <button
                        type="button"
                        onClick={handleReleaseHandsWindow}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-input border border-surface/35 px-3 py-2 text-sm font-semibold text-surface hover:bg-surface/10"
                      >
                        <span>Buông tay (lặp từ)</span>
                      </button>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => releaseCamera("Đã tắt camera Studio.")}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-input border border-surface/25 px-3 py-1.5 text-xs font-semibold text-surface/90 hover:bg-surface/10"
                  >
                    <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Tắt camera</span>
                  </button>
                </div>
              </div>
            )}

            {cameraNotice ? (
              <div
                role="status"
                className="rounded-input border border-warning/30 bg-warning-bg px-4 py-3 text-sm font-medium text-warning"
              >
                {cameraNotice}
              </div>
            ) : null}

            {/* Provisional Token Box */}
            <div
              aria-live="polite"
              className="rounded-panel border border-border bg-surface p-4 shadow-sm"
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Token tạm (đang giữ tay)
              </p>
              {stabilizer.provisional ? (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-input border border-warning/40 bg-warning-bg px-3 py-1.5 text-base font-bold text-warning">
                      {stabilizer.provisional.gloss}
                    </span>
                    <span className="text-xs text-ink-muted">
                      ({Math.round(stabilizer.provisional.confidence * 100)}%) ·
                      Sẽ tự chốt sau khoảng nghỉ
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCommitPauseNow}
                    className="inline-flex min-h-[44px] items-center rounded-input bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    Chốt ngay
                  </button>
                </div>
              ) : (
                <p className="mt-1 text-sm text-ink-muted">
                  Chưa có token tạm.{" "}
                  {stabilizer.releaseReadyForRepeat
                    ? "Đã qua khoảng buông tay — có thể lặp lại từ vừa chốt."
                    : ""}
                </p>
              )}
            </div>
          </section>

          {/* Right Column (Desktop): Editable Committed Tokens & Separate LLM Compose */}
          <section
            aria-label="Danh sách token đã chốt và gợi ý câu"
            className="space-y-5 lg:col-span-5"
          >
            {/* Committed Token List */}
            <div className="rounded-panel border border-border bg-surface p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-ink">
                  Dải token đã chốt ({stabilizer.committed.length}/64)
                </h2>
                {stabilizer.committed.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStabilizer((prev) => clearAllTokens(prev));
                      setComposeState({ state: "idle" });
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1 rounded-input border border-border-strong px-3 py-1.5 text-xs font-semibold text-error hover:bg-error-bg"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Xóa tất cả</span>
                  </button>
                ) : null}
              </div>

              {stabilizer.committed.length === 0 ? (
                <p className="mt-3 text-sm text-ink-muted">
                  Chưa có token nào. Hãy ký qua camera hoặc thêm token thủ công
                  bên dưới.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {stabilizer.committed.map((tok, index) => (
                    <li
                      key={tok.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-input border border-border bg-canvas px-3 py-2"
                    >
                      {editingId === tok.id ? (
                        <div className="flex flex-1 items-center gap-2">
                          <input
                            aria-label={`Sửa token thứ ${index + 1}`}
                            value={editingValue}
                            onChange={(e) => setEditingValue(e.target.value)}
                            className="min-h-[40px] flex-1 rounded-input border border-border-strong bg-surface px-2.5 text-sm font-semibold text-ink"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveEditedToken(tok.id)}
                            className="min-h-[40px] rounded-input bg-primary px-3 text-xs font-semibold text-primary-foreground"
                          >
                            Lưu
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="min-h-[40px] rounded-input border border-border-strong bg-surface px-2.5 text-xs font-semibold text-ink"
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium text-ink-muted">
                              #{index + 1}
                            </span>
                            <span className="font-semibold text-ink">
                              {tok.gloss}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`Sửa token ${tok.gloss}`}
                              onClick={() => {
                                setEditingId(tok.id);
                                setEditingValue(tok.gloss);
                              }}
                              className="inline-flex min-h-[40px] items-center gap-1 rounded-input border border-border-strong bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-canvas"
                            >
                              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Sửa</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`Xóa token ${tok.gloss}`}
                              onClick={() =>
                                setStabilizer((prev) =>
                                  removeToken(prev, tok.id),
                                )
                              }
                              className="inline-flex min-h-[40px] items-center gap-1 rounded-input border border-border-strong bg-surface px-2.5 text-xs font-semibold text-error hover:bg-error-bg"
                            >
                              <Trash2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>Xóa</span>
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {/* Manual Token Insert Form */}
              <form
                onSubmit={handleAddManualToken}
                className="mt-4 flex flex-wrap items-end gap-2 border-t border-border pt-4"
              >
                <div className="min-w-[140px] flex-1">
                  <label
                    htmlFor="studio-manual-token"
                    className="block text-xs font-semibold text-ink"
                  >
                    Chèn token thủ công
                  </label>
                  <input
                    id="studio-manual-token"
                    value={manualGloss}
                    onChange={(e) => setManualGloss(e.target.value)}
                    placeholder="WATER, NOT, MINH..."
                    className="mt-1 min-h-[44px] w-full rounded-input border border-border-strong bg-canvas px-3 text-sm text-ink"
                  />
                </div>
                <div className="w-24">
                  <label
                    htmlFor="studio-manual-pos"
                    className="block text-xs font-semibold text-ink"
                  >
                    Vị trí (0..)
                  </label>
                  <input
                    id="studio-manual-pos"
                    type="number"
                    min={0}
                    max={stabilizer.committed.length}
                    value={manualInsertPos}
                    onChange={(e) => setManualInsertPos(e.target.value)}
                    placeholder="Cuối"
                    className="mt-1 min-h-[44px] w-full rounded-input border border-border-strong bg-canvas px-2.5 text-sm text-ink"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-input border border-border-strong bg-surface px-3.5 py-2 text-sm font-semibold text-ink hover:bg-canvas"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Chèn</span>
                </button>
              </form>
            </div>

            {/* Compose Controls & Separate LLM Output Card */}
            <section
              aria-label="Câu gợi ý từ LLM"
              className="space-y-4 rounded-panel border border-primary/30 bg-surface p-5 shadow-sm"
            >
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />
                <h2 className="text-lg font-semibold text-ink">
                  Câu gợi ý từ LLM (tách biệt với token gốc)
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-sm">
                <label className="flex items-center gap-2 font-medium text-ink">
                  <span>Ngôn ngữ:</span>
                  <select
                    aria-label="Ngôn ngữ ghép câu"
                    value={locale}
                    onChange={(e) =>
                      setLocale(e.target.value === "en" ? "en" : "vi")
                    }
                    className="min-h-[40px] rounded-input border border-border-strong bg-canvas px-2.5 text-sm font-semibold text-ink"
                  >
                    <option value="vi">Tiếng Việt (vi)</option>
                    <option value="en">English (en)</option>
                  </select>
                </label>

                <label className="inline-flex min-h-[40px] items-center gap-2 text-sm text-ink">
                  <input
                    type="checkbox"
                    checked={preserveNegation}
                    onChange={(e) => setPreserveNegation(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                  <span>Giữ nguyên phủ định/nghi vấn</span>
                </label>
              </div>

              <button
                type="button"
                disabled={
                  stabilizer.committed.length === 0 ||
                  composeState.state === "loading"
                }
                onClick={() => void handleComposeSentence()}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-input bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
              >
                {composeState.state === "loading" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {composeState.state === "loading"
                    ? "Đang gợi ý câu…"
                    : "Gợi ý câu"}
                </span>
              </button>

              {composeState.state === "ok" ? (
                <div className="space-y-3 rounded-panel border border-success/30 bg-success-bg p-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-success">
                    Đề xuất câu tự nhiên (chưa phải token gốc)
                  </p>
                  <p
                    data-testid="llm-suggested-sentence"
                    className="text-lg font-semibold text-ink"
                  >
                    {composeState.sentence}
                  </p>
                  <p className="text-xs text-ink-muted">
                    Token nguồn: {composeState.tokens.join(" · ")}
                  </p>

                  <label className="flex min-h-[44px] items-center gap-2 rounded-input border border-border bg-surface px-3 py-2 text-sm font-medium text-ink">
                    <input
                      type="checkbox"
                      checked={composeState.confirmedForSpeech}
                      onChange={(e) =>
                        setComposeState((prev) =>
                          prev.state === "ok"
                            ? {
                                ...prev,
                                confirmedForSpeech: e.target.checked,
                              }
                            : prev,
                        )
                      }
                      className="h-4 w-4 accent-primary"
                    />
                    <span>Xác nhận câu trước khi đọc thành tiếng</span>
                  </label>

                  <button
                    type="button"
                    disabled={!composeState.confirmedForSpeech}
                    onClick={handleSpeakConfirmedSentence}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                    <span>Đọc thành tiếng</span>
                  </button>

                  {composeState.ttsMessage ? (
                    <div
                      role="status"
                      className="flex items-center gap-2 text-xs font-medium text-ink"
                    >
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-success"
                        aria-hidden="true"
                      />
                      <span>{composeState.ttsMessage}</span>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {composeState.state === "fallback" ? (
                <div
                  role="status"
                  className="space-y-2 rounded-panel border border-warning/30 bg-warning-bg p-4 text-sm text-ink"
                >
                  <div className="flex items-center gap-2 font-semibold text-warning">
                    <AlertTriangle
                      className="h-4 w-4 shrink-0"
                      aria-hidden="true"
                    />
                    <span>Chế độ dự phòng (LLM fallback)</span>
                  </div>
                  <p>{composeState.reason}</p>
                  <p className="text-xs font-medium text-ink-muted">
                    Dải token được giữ nguyên: {composeState.tokens.join(" · ")}
                  </p>
                </div>
              ) : null}
            </section>
          </section>
        </div>
      )}
    </div>
  );
}
