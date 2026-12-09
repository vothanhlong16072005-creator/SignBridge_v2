"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Camera,
  CameraOff,
  CheckCircle2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Square,
  Video,
  X,
} from "lucide-react";
import type { z } from "zod";
import { ApiError, contracts } from "@signbridge/api-sdk";
import pilotGolden from "@signbridge/ml-contract/fixtures/pilot-golden.json";
import { useApi } from "@/components/providers/ApiProvider";
import { SignVideoPlayer } from "@/components/video/SignVideoPlayer";
import { resolvePlaybackUrl } from "@/lib/media-url";
import {
  formatRecordingTimer,
  stopMediaStreamTracks,
} from "@/components/practice/state-machine";

type SignDetail = z.infer<typeof contracts.signDetail>;
type ConsentRecord = z.infer<typeof contracts.consent>;
export type LandmarkSequence = [number, number, number][][];

export interface ReverseCandidateItem {
  sign: SignDetail;
  score: number;
}

type PanelStage =
  | { status: "checking_consent" }
  | { status: "offline"; message: string }
  | { status: "consent_prompt"; termsVersion: string; notice: string | null }
  | {
      status: "camera_prompt";
      deniedReason: string | null;
      interruptedNotice: string | null;
    }
  | { status: "camera_ready" }
  | { status: "recording"; elapsedMs: number }
  | { status: "searching" }
  | {
      status: "results";
      requestId: string;
      candidates: ReverseCandidateItem[];
      savedIds: Set<string>;
      feedbackChoice: string | null | undefined;
      feedbackNotice: string | null;
    }
  | { status: "insufficient_signal"; reason: string }
  | { status: "error"; message: string; retryable: boolean };

export interface ReverseSearchPanelProps {
  isOpen: boolean;
  onClose: () => void;
  requestStream?: () => Promise<MediaStream>;
  captureLandmarksProvider?: () => LandmarkSequence;
}

const DEFAULT_REVERSE_MODEL_VERSION = contracts.REVERSE_SEARCH_MODEL_VERSION;
const DEFAULT_REVERSE_SCHEMA_VERSION = contracts.REVERSE_SEARCH_SCHEMA_VERSION;
const HOLISTIC_LANDMARK_COUNT = contracts.REVERSE_SEARCH_LANDMARKS_PER_FRAME;

function isConsentActive(record: ConsentRecord | undefined): boolean {
  if (!record?.granted) return false;
  if (!record.expires_at) return true;
  const expiresMs = Date.parse(record.expires_at);
  return Number.isNaN(expiresMs) || expiresMs > Date.now();
}

export function buildDefaultReverseLandmarks(): LandmarkSequence {
  const sparseFrames = pilotGolden.frames as unknown as ReadonlyArray<
    readonly (readonly [number, readonly [number, number, number]])[]
  >;
  const frames: LandmarkSequence = sparseFrames.slice(0, 300).map((sparse) => {
    const dense: [number, number, number][] = Array.from(
      { length: HOLISTIC_LANDMARK_COUNT },
      () => [0, 0, 0],
    );
    for (const [idx, coords] of sparse) {
      if (idx >= 0 && idx < HOLISTIC_LANDMARK_COUNT) {
        dense[idx] = [coords[0], coords[1], coords[2]];
      }
    }
    return dense;
  });

  while (frames.length < 2 && frames.length > 0) {
    frames.push(frames[0]!);
  }
  return frames;
}

export function ReverseSearchPanel({
  isOpen,
  onClose,
  requestStream,
  captureLandmarksProvider,
}: ReverseSearchPanelProps) {
  const { client, apiBaseUrl } = useApi();
  const [stage, setStage] = useState<PanelStage>({ status: "checking_consent" });
  const [grantingConsent, setGrantingConsent] = useState(false);
  const [requestingCamera, setRequestingCamera] = useState(false);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [togglingSaveId, setTogglingSaveId] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<number>(0);
  const mountedRef = useRef(true);
  const consentAcceptBtnRef = useRef<HTMLButtonElement | null>(null);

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

  const handleClose = useCallback(() => {
    releaseCamera();
    onClose();
  }, [onClose, releaseCamera]);

  const checkConsentAndPrepare = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setStage({
        status: "offline",
        message:
          "Tra ngược ký hiệu cần kết nối mạng để đối chiếu tọa độ trên máy chủ. Bạn vẫn có thể tra từ điển bằng chữ bình thường.",
      });
      return;
    }

    setStage({ status: "checking_consent" });
    try {
      const consents = await client.consents();
      if (!mountedRef.current) return;
      const reverseRecord = consents.find(
        (item) => item.purpose === "reverse_landmarks" && item.scope_key === "account",
      );
      if (isConsentActive(reverseRecord)) {
        setStage({
          status: "camera_prompt",
          deniedReason: null,
          interruptedNotice: null,
        });
      } else {
        setStage({
          status: "consent_prompt",
          termsVersion: reverseRecord?.terms_version || "v1",
          notice: null,
        });
      }
    } catch {
      if (!mountedRef.current) return;
      setStage({
        status: "error",
        message:
          "Không thể kiểm tra quyền tra ngược lúc này. Vui lòng kiểm tra kết nối mạng và thử lại.",
        retryable: true,
      });
    }
  }, [client]);

  useEffect(() => {
    mountedRef.current = true;
    if (!isOpen) {
      releaseCamera();
      return () => {
        mountedRef.current = false;
      };
    }

    void checkConsentAndPrepare();

    return () => {
      mountedRef.current = false;
      releaseCamera();
    };
  }, [checkConsentAndPrepare, isOpen, releaseCamera]);

  useEffect(() => {
    if (!isOpen) return;
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        releaseCamera();
        setStage((prev) => {
          if (
            prev.status === "camera_ready" ||
            prev.status === "recording" ||
            prev.status === "searching"
          ) {
            return {
              status: "camera_prompt",
              deniedReason: null,
              interruptedNotice:
                "Camera đã tự động dừng khi bạn rời trang hoặc chuyển tab.",
            };
          }
          return prev;
        });
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [isOpen, releaseCamera]);

  useEffect(() => {
    if (!isOpen || stage.status !== "consent_prompt") return;
    consentAcceptBtnRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [handleClose, isOpen, stage.status]);

  useEffect(() => {
    if (
      (stage.status === "camera_ready" || stage.status === "recording") &&
      videoRef.current &&
      streamRef.current &&
      videoRef.current.srcObject !== streamRef.current
    ) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [stage.status]);

  if (!isOpen) return null;

  const handleGrantConsent = async (termsVersion: string) => {
    if (grantingConsent) return;
    setGrantingConsent(true);
    try {
      await client.setConsent("reverse_landmarks", {
        scope_key: "account",
        granted: true,
        terms_version: termsVersion,
      });
      if (!mountedRef.current) return;
      setStage({
        status: "camera_prompt",
        deniedReason: null,
        interruptedNotice: null,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiError && err.status === 409) {
        const nextVersion = err.termsVersion ?? "v2";
        setStage({
          status: "consent_prompt",
          termsVersion: nextVersion,
          notice: `Điều khoản đã cập nhật lên phiên bản ${nextVersion}. Vui lòng xác nhận lại để bật tra ngược.`,
        });
      } else {
        setStage({
          status: "consent_prompt",
          termsVersion,
          notice: "Không thể lưu quyền tra ngược. Vui lòng thử lại.",
        });
      }
    } finally {
      if (mountedRef.current) {
        setGrantingConsent(false);
      }
    }
  };

  const handleOpenCamera = async () => {
    if (requestingCamera) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setStage({
        status: "offline",
        message:
          "Bạn đang ngoại tuyến. Tra ngược ký hiệu bằng camera cần kết nối mạng.",
      });
      return;
    }

    setRequestingCamera(true);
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
      setStage({ status: "camera_ready" });
    } catch {
      if (!mountedRef.current) return;
      setStage({
        status: "camera_prompt",
        deniedReason:
          "Trình duyệt đã từ chối quyền camera hoặc không tìm thấy webcam. Bạn vẫn có thể tra từ điển bằng chữ.",
        interruptedNotice: null,
      });
    } finally {
      if (mountedRef.current) {
        setRequestingCamera(false);
      }
    }
  };

  const handleStartRecording = () => {
    startedAtRef.current = Date.now();
    setStage({ status: "recording", elapsedMs: 0 });
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setStage((prev) =>
        prev.status === "recording"
          ? { status: "recording", elapsedMs: Date.now() - startedAtRef.current }
          : prev,
      );
    }, 250);
  };

  const handleCancelRecording = () => {
    releaseCamera();
    setStage({
      status: "camera_prompt",
      deniedReason: null,
      interruptedNotice: "Đã hủy lượt ghi và tắt camera an toàn.",
    });
  };

  const handleStopAndSearch = async () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      releaseCamera();
      setStage({
        status: "offline",
        message:
          "Mất kết nối mạng trước khi gửi tọa độ tra ngược. Vui lòng kết nối lại để thử lại.",
      });
      return;
    }

    setStage({ status: "searching" });
    try {
      const landmarks = captureLandmarksProvider
        ? captureLandmarksProvider()
        : buildDefaultReverseLandmarks();

      const res = await client.reverseSearch({
        model_version: DEFAULT_REVERSE_MODEL_VERSION,
        schema_version: DEFAULT_REVERSE_SCHEMA_VERSION,
        landmarks: landmarks.slice(0, 300),
      });

      if (!mountedRef.current) return;

      if (res.status === "insufficient_signal" || res.candidates.length === 0) {
        setStage({
          status: "insufficient_signal",
          reason: "Chưa thấy đủ hai tay. Lùi máy một chút rồi thử lại.",
        });
        return;
      }

      const topFive = res.candidates.slice(0, 5);
      const [details, savedRes] = await Promise.all([
        Promise.all(topFive.map((item) => client.sign(item.sign_id))),
        client.savedSigns({ limit: 50 }).catch(() => ({
          items: [],
          next_cursor: null,
        })),
      ]);

      if (!mountedRef.current) return;

      const candidates: ReverseCandidateItem[] = topFive.map((cand, idx) => ({
        sign: details[idx]!,
        score: cand.score,
      }));
      const savedIds = new Set(savedRes.items.map((item) => item.id));

      setStage({
        status: "results",
        requestId: res.request_id,
        candidates,
        savedIds,
        feedbackChoice: undefined,
        feedbackNotice: null,
      });
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiError && err.status === 403) {
        setStage({
          status: "consent_prompt",
          termsVersion: "v1",
          notice:
            "Quyền gửi tọa độ tra ngược chưa được bật hoặc đã thu hồi. Vui lòng đồng ý trước khi tiếp tục.",
        });
        return;
      }
      if (err instanceof ApiError && (err.status === 429 || err.status === 503)) {
        setStage({
          status: "error",
          message:
            err.status === 429
              ? "Bạn đang tra ngược quá nhanh. Vui lòng chờ một lát rồi thử lại."
              : "Dịch vụ tra ngược tạm thời bận. Vui lòng thử lại sau ít giây.",
          retryable: true,
        });
        return;
      }
      setStage({
        status: "error",
        message:
          "Không thể hoàn tất tra ngược do lỗi mạng hoặc máy chủ. Bạn vẫn có thể tiếp tục dùng từ điển chữ.",
        retryable: true,
      });
    }
  };

  const handleToggleSaveCandidate = async (signId: string) => {
    if (stage.status !== "results" || togglingSaveId) return;
    setTogglingSaveId(signId);
    const alreadySaved = stage.savedIds.has(signId);
    try {
      if (alreadySaved) {
        await client.unsaveSign(signId);
      } else {
        await client.saveSign(signId);
      }
      if (!mountedRef.current) return;
      setStage((prev) => {
        if (prev.status !== "results") return prev;
        const nextSaved = new Set(prev.savedIds);
        if (alreadySaved) {
          nextSaved.delete(signId);
        } else {
          nextSaved.add(signId);
        }
        return { ...prev, savedIds: nextSaved };
      });
    } finally {
      if (mountedRef.current) {
        setTogglingSaveId(null);
      }
    }
  };

  const handleSubmitFeedback = async (selectedSignId: string | null) => {
    if (
      stage.status !== "results" ||
      submittingFeedback ||
      stage.feedbackChoice !== undefined
    ) {
      return;
    }

    const requestId = stage.requestId;
    setSubmittingFeedback(true);
    try {
      await client.feedback(requestId, selectedSignId);
      if (!mountedRef.current) return;
      setStage((prev) => {
        if (prev.status !== "results" || prev.requestId !== requestId) {
          return prev;
        }
        return {
          ...prev,
          feedbackChoice: selectedSignId,
          feedbackNotice:
            selectedSignId === null
              ? "Đã ghi nhận phản hồi: Không có từ phù hợp."
              : "Đã ghi nhận lựa chọn ký hiệu của bạn.",
        };
      });
    } catch (err) {
      if (!mountedRef.current) return;
      const msg =
        err instanceof ApiError && err.status === 409
          ? "Lượt tra này đã được gửi phản hồi trước đó."
          : err instanceof ApiError && (err.status === 410 || err.status === 404)
            ? "Phiên tra ngược đã hết hạn, không thể gửi phản hồi."
            : "Không thể gửi phản hồi lúc này. Vui lòng thử lại.";
      setStage((prev) =>
        prev.status === "results" ? { ...prev, feedbackNotice: msg } : prev,
      );
    } finally {
      if (mountedRef.current) {
        setSubmittingFeedback(false);
      }
    }
  };

  const handleRetryCamera = () => {
    if (streamRef.current) {
      setStage({ status: "camera_ready" });
    } else {
      void checkConsentAndPrepare();
    }
  };

  const isCameraVisible =
    stage.status === "camera_ready" ||
    stage.status === "recording" ||
    stage.status === "searching" ||
    stage.status === "results" ||
    stage.status === "insufficient_signal" ||
    stage.status === "error";

  return (
    <section
      aria-label="Tra ngược ký hiệu bằng camera"
      className="space-y-4 rounded-panel border border-primary/30 bg-surface p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            Tra ngược bằng camera
          </p>
          <h2 className="text-[24px] font-semibold leading-[32px] text-ink">
            Ký hiệu trước camera để tìm từ tương ứng
          </h2>
        </div>

        <button
          type="button"
          onClick={handleClose}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
        >
          <X className="h-4 w-4" aria-hidden="true" />
          <span>Đóng tra ngược</span>
        </button>
      </div>

      {stage.status === "checking_consent" ? (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-input bg-canvas p-4 text-sm font-medium text-ink"
        >
          <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          <span>Đang kiểm tra trạng thái quyền riêng tư…</span>
        </div>
      ) : null}

      {stage.status === "offline" ? (
        <div
          role="alert"
          className="space-y-3 rounded-panel border border-warning/30 bg-warning-bg p-5 text-sm text-ink"
        >
          <div className="flex items-center gap-2 font-semibold text-warning">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Không có kết nối mạng</span>
          </div>
          <p>{stage.message}</p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void checkConsentAndPrepare()}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Thử kiểm tra lại</span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex min-h-[44px] items-center rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
            >
              Tiếp tục tra bằng chữ
            </button>
          </div>
        </div>
      ) : null}

      {stage.status === "consent_prompt" ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reverse-consent-heading"
          className="rounded-panel border border-primary/40 bg-canvas p-6 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <div className="rounded-input bg-surface p-2.5 text-primary">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <h3
                id="reverse-consent-heading"
                className="text-xl font-semibold text-ink"
              >
                Xác nhận quyền gửi tọa độ để tra ngược
              </h3>
              <p className="text-sm leading-6 text-ink-muted">
                Chỉ gửi chuỗi tọa độ bàn tay và cơ thể (<code>landmarks</code>)
                lên máy chủ khi bạn chủ động bấm tra ngược. SignBridge không
                lưu hay gửi video thô từ camera của bạn.
              </p>
              <p className="text-xs font-medium text-ink-muted">
                Điều khoản áp dụng: {stage.termsVersion} · Bạn có thể thu hồi bất
                kỳ lúc nào trong mục Hồ sơ.
              </p>
            </div>
          </div>

          {stage.notice ? (
            <div
              role="alert"
              className="mt-4 rounded-input border border-warning/30 bg-warning-bg px-4 py-3 text-sm font-medium text-warning"
            >
              {stage.notice}
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              ref={consentAcceptBtnRef}
              type="button"
              disabled={grantingConsent}
              onClick={() => void handleGrantConsent(stage.termsVersion)}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-input bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>
                {grantingConsent
                  ? "Đang lưu xác nhận…"
                  : `Đồng ý và bật tra ngược (${stage.termsVersion})`}
              </span>
            </button>

            <button
              type="button"
              onClick={handleClose}
              className="inline-flex min-h-[48px] items-center justify-center rounded-input border border-border-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-canvas"
            >
              Từ chối, tiếp tục tra bằng chữ
            </button>
          </div>
        </div>
      ) : null}

      {stage.status === "camera_prompt" ? (
        <div className="rounded-panel border border-border bg-canvas p-5">
          <div className="flex items-start gap-3">
            <div className="rounded-input bg-surface p-2.5 text-primary">
              <Camera className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-lg font-semibold text-ink">
                Mở camera để ghi 1 lượt ký hiệu
              </h3>
              <p className="text-sm leading-6 text-ink-muted">
                Đưa hai bàn tay và thân trên vào khung hình. Chỉ gửi tọa độ
                landmark của lượt bạn bấm dừng, và camera sẽ tắt ngay khi rời
                trang hoặc chuyển tab.
              </p>
            </div>
          </div>

          {stage.interruptedNotice ? (
            <div
              role="status"
              className="mt-4 rounded-input border border-warning/30 bg-warning-bg px-4 py-3 text-sm font-medium text-warning"
            >
              {stage.interruptedNotice}
            </div>
          ) : null}

          {stage.deniedReason ? (
            <div
              role="alert"
              className="mt-4 rounded-input border border-error/30 bg-error-bg px-4 py-3 text-sm font-medium text-error"
            >
              {stage.deniedReason}
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={requestingCamera}
              onClick={() => void handleOpenCamera()}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-input bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
            >
              <Video className="h-4 w-4" aria-hidden="true" />
              <span>
                {requestingCamera ? "Đang mở camera…" : "Cho phép và mở camera"}
              </span>
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-input border border-border-strong bg-surface px-4 py-2.5 text-sm font-semibold text-ink hover:bg-canvas"
            >
              <CameraOff className="h-4 w-4" aria-hidden="true" />
              <span>Quay lại tra bằng chữ</span>
            </button>
          </div>
        </div>
      ) : null}

      {isCameraVisible ? (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-video border-2 border-camera-surround bg-camera-surround text-surface">
            <div className="relative aspect-video w-full bg-camera-surround">
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                aria-label="Xem trước camera tra ngược ký hiệu"
                className="h-full w-full -scale-x-100 object-cover"
              />

              {stage.status === "recording" ? (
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
                    {formatRecordingTimer(stage.elapsedMs)}
                  </span>
                </div>
              ) : (
                <div className="absolute left-3 top-3 rounded-input bg-camera-surround/95 px-3 py-1.5 text-xs font-semibold text-surface">
                  Tra ngược bằng tọa độ landmark (không gửi video thô)
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface/15 bg-camera-surround px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                {stage.status === "camera_ready" && (
                  <button
                    type="button"
                    onClick={handleStartRecording}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    <span>Bắt đầu ghi</span>
                  </button>
                )}

                {stage.status === "recording" && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleStopAndSearch()}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                    >
                      <Square className="h-4 w-4" aria-hidden="true" />
                      <span>Dừng và tra ngược</span>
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

                {stage.status === "searching" && (
                  <span
                    role="status"
                    className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-surface"
                  >
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Đang đối chiếu tọa độ ký hiệu…</span>
                  </span>
                )}

                {(stage.status === "results" ||
                  stage.status === "insufficient_signal" ||
                  stage.status === "error") && (
                  <button
                    type="button"
                    onClick={handleRetryCamera}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-input bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Ghi lượt khác</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  releaseCamera();
                  setStage({
                    status: "camera_prompt",
                    deniedReason: null,
                    interruptedNotice: "Đã tắt camera an toàn.",
                  });
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-input border border-surface/25 px-3 py-1.5 text-xs font-semibold text-surface/90 hover:bg-surface/10"
              >
                <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Tắt camera</span>
              </button>
            </div>
          </div>

          {stage.status === "insufficient_signal" ? (
            <div
              role="status"
              className="rounded-panel border border-warning/30 bg-warning-bg p-5 text-ink"
            >
              <div className="flex items-center gap-2 text-warning">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h3 className="text-lg font-semibold">{stage.reason}</h3>
              </div>
              <p className="mt-1 text-sm text-ink-muted">
                Hãy đảm bảo hai tay nằm gọn trong khung hình rồi thử lại.
              </p>
            </div>
          ) : null}

          {stage.status === "error" ? (
            <div
              role="alert"
              className="rounded-panel border border-error/30 bg-error-bg p-5 text-ink"
            >
              <p className="text-sm font-semibold text-error">{stage.message}</p>
            </div>
          ) : null}

          {stage.status === "results" ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-lg font-semibold text-ink">
                    Tối đa {stage.candidates.length} ứng viên phù hợp nhất
                  </h3>
                  <p className="text-sm text-ink-muted">
                    Xem video đối chiếu và chỉ bấm chọn nếu muốn gửi phản hồi cải
                    thiện tra ngược.
                  </p>
                </div>
              </div>

              {stage.feedbackNotice ? (
                <div
                  role="status"
                  aria-live="polite"
                  className="flex items-center gap-2 rounded-input border border-success/30 bg-success-bg px-4 py-3 text-sm font-medium text-success"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{stage.feedbackNotice}</span>
                </div>
              ) : null}

              <ul className="grid gap-4 md:grid-cols-2">
                {stage.candidates.map((candidate, index) => {
                  const primaryVideo = candidate.sign.media.find(
                    (m) => m.kind === "video" && m.is_primary && !m.revoked_at,
                  );
                  const isSaved = stage.savedIds.has(candidate.sign.id);
                  const isSelected = stage.feedbackChoice === candidate.sign.id;
                  const feedbackLocked = stage.feedbackChoice !== undefined;

                  return (
                    <li
                      key={candidate.sign.id}
                      className={`flex flex-col justify-between gap-4 rounded-panel border bg-canvas p-4 ${
                        isSelected
                          ? "border-primary ring-2 ring-primary/30"
                          : "border-border"
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-xs font-semibold uppercase tracking-wide text-primary">
                              Ứng viên #{index + 1} ·{" "}
                              {Math.round(candidate.score * 100)}%
                            </span>
                            <h4 className="text-xl font-semibold text-ink">
                              {candidate.sign.gloss.toUpperCase()}
                            </h4>
                            <p className="text-sm text-ink-muted">
                              {candidate.sign.meaning_vi}
                            </p>
                          </div>

                          <button
                            type="button"
                            disabled={togglingSaveId === candidate.sign.id}
                            aria-pressed={isSaved}
                            onClick={() =>
                              void handleToggleSaveCandidate(candidate.sign.id)
                            }
                            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-input border px-3 py-1.5 text-xs font-semibold transition-colors duration-state ${
                              isSaved
                                ? "border-primary bg-success-bg text-success"
                                : "border-border-strong bg-surface text-ink hover:bg-canvas"
                            }`}
                          >
                            {isSaved ? (
                              <BookmarkCheck
                                className="h-4 w-4"
                                aria-hidden="true"
                              />
                            ) : (
                              <Bookmark className="h-4 w-4" aria-hidden="true" />
                            )}
                            <span>{isSaved ? "Đã lưu từ" : "Lưu từ"}</span>
                          </button>
                        </div>

                        <SignVideoPlayer
                          title={candidate.sign.meaning_vi}
                          gloss={candidate.sign.gloss}
                          meaningVi={candidate.sign.meaning_vi}
                          videoUrl={resolvePlaybackUrl(primaryVideo, apiBaseUrl)}
                          posterUrl={candidate.sign.poster_url}
                        />
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={submittingFeedback || feedbackLocked}
                          onClick={() =>
                            void handleSubmitFeedback(candidate.sign.id)
                          }
                          className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {isSelected ? "Đã chọn từ này" : "Chọn từ này"}
                        </button>
                        <Link
                          href={`/dictionary/${candidate.sign.id}`}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas"
                        >
                          Chi tiết
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-panel border border-border bg-canvas p-4">
                <p className="text-sm text-ink-muted">
                  Nếu không có ứng viên nào khớp với ký hiệu bạn vừa thực hiện:
                </p>
                <button
                  type="button"
                  disabled={
                    submittingFeedback || stage.feedbackChoice !== undefined
                  }
                  onClick={() => void handleSubmitFeedback(null)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-input border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink hover:bg-canvas disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {stage.feedbackChoice === null
                    ? "Đã báo: Không có từ phù hợp"
                    : "Không có từ phù hợp"}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

