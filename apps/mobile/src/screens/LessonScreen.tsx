import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useMobile } from "@/app/MobileContext";
import { OfflineLatencyTracker } from "@/inference/latency-tracker";
import {
  bindCameraAppStateCleanup,
  createOfflineVisionController,
} from "@/inference/offline-vision";
import { createUuidV4 } from "@/lib/utils/uuid";
import { resolveMobilePlaybackUrl } from "@/lib/media-url";
import { VideoPlayerBox } from "@/screens/VideoPlayerBox";
import { COLORS, RADII, SPACING, TOUCH_TARGET, TYPOGRAPHY } from "@/styles/tokens";
import { SignBridgeVisionView } from "../../modules/signbridge-vision/src";

type LessonDetail = z.infer<typeof contracts.lessonDetail>;
type SignDetail = z.infer<typeof contracts.signDetail>;
type LessonSubStep = "watch" | "quiz" | "recall" | "practice";

const STEP_LABELS: Record<LessonSubStep, string> = {
  watch: "1. Xem",
  quiz: "2. Chọn nghĩa",
  recall: "3. Tự nhớ",
  practice: "4. Luyện camera",
};

type PracticeOutcomeState =
  | { status: "permission_prompt"; notice: string | null }
  | { status: "ready" }
  | { status: "recording"; startedAtMs: number; elapsedMs: number }
  | { status: "processing" }
  | {
      status: "matched";
      label: string;
      confidence: number;
      totalMs: number;
      runtime: string;
    }
  | {
      status: "mismatch";
      label: string;
      confidence: number;
      totalMs: number;
      runtime: string;
    }
  | { status: "insufficient_signal"; reason: string };

export function LessonScreen({
  lessonId,
  standaloneSign = null,
  onExit,
}: {
  lessonId: string | null;
  standaloneSign?: SignDetail | null;
  onExit: () => void;
}) {
  const { activeUid, apiBaseUrl, client, repo, isOnline, syncOutboxNow } = useMobile();
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;

  const [lesson, setLesson] = useState<LessonDetail | null>(null);
  const [lockedRevision, setLockedRevision] = useState(1);
  const [position, setPosition] = useState(0);
  const [subStep, setSubStep] = useState<LessonSubStep>(
    standaloneSign ? "practice" : "watch",
  );
  const [signsById, setSignsById] = useState<Record<string, SignDetail>>({});
  const [localVideoById, setLocalVideoById] = useState<
    Record<string, string | null>
  >({});
  const [completed, setCompleted] = useState(false);
  const [assisted, setAssisted] = useState(false);
  const [recallRevealed, setRecallRevealed] = useState(false);
  const [quizFeedback, setQuizFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [practiceState, setPracticeState] = useState<PracticeOutcomeState>({
    status: "permission_prompt",
    notice: null,
  });
  const [cameraActive, setCameraActive] = useState(false);
  const [previewFps, setPreviewFps] = useState(0);
  const [loadedRuntime, setLoadedRuntime] = useState<
    "litert" | "fixture-fallback"
  >("fixture-fallback");

  const vision = useMemo(() => createOfflineVisionController(), []);
  const latencyTracker = useMemo(() => new OfflineLatencyTracker(), []);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopCameraSafely = useCallback(
    (notice: string | null = null) => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setCameraActive(false);
      void vision.stopSession();
      setPracticeState((prev) =>
        prev.status === "ready" ||
        prev.status === "recording" ||
        prev.status === "processing"
          ? { status: "permission_prompt", notice }
          : prev,
      );
    },
    [vision],
  );

  // Stop CameraX immediately on unmount or AppState background/inactive
  useEffect(() => {
    const unbind = bindCameraAppStateCleanup(AppState, () => {
      stopCameraSafely(
        "Ứng dụng vừa xuống nền nên camera đã tự động tắt để bảo vệ quyền riêng tư.",
      );
    });
    return () => {
      unbind();
      stopCameraSafely(null);
    };
  }, [stopCameraSafely]);

  const loadOfflineOrRemoteLesson = useCallback(async () => {
    if (!activeUid) {
      setErrorMsg("Vui lòng đăng nhập để bắt đầu bài học.");
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const localSigns = await repo.listSigns(activeUid);
      const signMap: Record<string, SignDetail> = {};
      const videoMap: Record<string, string | null> = {};
      for (const item of localSigns) {
        signMap[item.sign.id] = item.sign;
        videoMap[item.sign.id] = item.localVideoUri;
      }

      if (standaloneSign) {
        signMap[standaloneSign.id] = standaloneSign;
        setSignsById(signMap);
        setLocalVideoById(videoMap);
        setLoading(false);
        return;
      }

      if (!lessonId) {
        setErrorMsg("Không xác định được bài học.");
        setLoading(false);
        return;
      }

      const existingProg = await repo.getProgress(activeUid, lessonId);
      let resolvedLesson = await repo.getLesson(
        activeUid,
        lessonId,
        existingProg?.locked_revision,
      );

      if (!resolvedLesson && isOnline) {
        resolvedLesson = await client.lesson(
          lessonId,
          existingProg?.locked_revision,
        );
      }

      if (!resolvedLesson) {
        setErrorMsg(
          "Bài học chưa được tải về máy. Vui lòng vào Cá nhân để tải gói offline.",
        );
        setLoading(false);
        return;
      }

      const rev = existingProg?.locked_revision ?? resolvedLesson.revision;
      setLockedRevision(rev);

      if (isOnline && Object.keys(signMap).length === 0) {
        const remoteSigns = await client
          .signs({ limit: 50 })
          .catch(() => ({ items: [] }));
        for (const summary of remoteSigns.items) {
          const detail = await client.sign(summary.id).catch(() => null);
          if (detail) {
            signMap[detail.id] = detail;
          }
        }
      }

      // Load active pack's LiteRT model if available locally
      const activePack = await repo.getActivePack(
        activeUid,
        resolvedLesson.pack_id,
      );
      if (activePack?.modelUri && activePack.labelsUri) {
        const runtime = await vision.loadPackModel({
          modelUri: activePack.modelUri,
          labelsUri: activePack.labelsUri,
          manifestJson: JSON.stringify(activePack.manifest),
        });
        setLoadedRuntime(runtime);
      }

      if (existingProg) {
        if (existingProg.status === "completed") {
          setCompleted(true);
          setPosition(Math.max(0, resolvedLesson.steps.length - 1));
        } else {
          setPosition(
            Math.min(
              existingProg.current_position,
              Math.max(0, resolvedLesson.steps.length - 1),
            ),
          );
        }
      } else {
        await repo.saveProgressOnly(
          activeUid,
          lessonId,
          {
            locked_revision: rev,
            current_position: 0,
            status: "in_progress",
          },
          resolvedLesson.steps.length,
        );
      }

      setSignsById(signMap);
      setLocalVideoById(videoMap);
      setLesson(resolvedLesson);
    } catch {
      setErrorMsg("Không thể mở bài học lúc này. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }, [activeUid, client, isOnline, lessonId, repo, standaloneSign, vision]);

  useEffect(() => {
    void loadOfflineOrRemoteLesson();
  }, [loadOfflineOrRemoteLesson]);

  const activeStep = lesson?.steps[position] ?? null;
  const activeSign =
    standaloneSign ?? (activeStep ? signsById[activeStep.sign_id] ?? null : null);

  const quizOptions = useMemo(() => {
    if (!activeSign) return [];
    const pool = Object.values(signsById).filter((s) => s.id !== activeSign.id);
    return [activeSign, ...pool.slice(0, 3)].sort((a, b) =>
      a.id.localeCompare(b.id),
    );
  }, [activeSign, signsById]);

  const handleSelectQuiz = async (option: SignDetail) => {
    if (!activeUid || !activeSign || !lesson) return;
    const ok = option.id === activeSign.id;
    await repo.recordAttemptAndProgress({
      uid: activeUid,
      attempt: {
        attempt_id: createUuidV4(),
        sign_id: activeSign.id,
        lesson_id: lesson.lesson_id,
        lesson_revision: lockedRevision,
        skill: "receptive",
        outcome: ok ? "matched" : "incorrect",
        occurred_at: new Date().toISOString(),
        assisted,
        model_version: lesson.minimum_model_version,
      },
    });
    setQuizFeedback({
      ok,
      text: ok
        ? `Chính xác! ${activeSign.gloss.toUpperCase()} nghĩa là "${activeSign.meaning_vi}".`
        : `Chưa đúng — "${option.meaning_vi}" là ${option.gloss.toUpperCase()}.`,
    });
  };

  const handleOpenCamera = async () => {
    if (Platform.OS === "android") {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        setPracticeState({
          status: "permission_prompt",
          notice:
            "Quyền camera chưa được cấp. Bạn vẫn có thể tiếp tục học phần Hiểu mà không cần camera.",
        });
        return;
      }
    }
    setCameraActive(true);
    await vision.startSession();
    setPracticeState({ status: "ready" });
  };

  const handleStartRecording = async () => {
    const startedAtMs = Date.now();
    await vision.startCapture();
    setPracticeState({ status: "recording", startedAtMs, elapsedMs: 0 });
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setPracticeState((prev) =>
        prev.status === "recording"
          ? { ...prev, elapsedMs: Date.now() - prev.startedAtMs }
          : prev,
      );
    }, 200);
  };

  const handleStopAndPredict = async () => {
    if (!activeUid || !activeSign) return;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const captureStartMs =
      practiceState.status === "recording" ? practiceState.startedAtMs : Date.now();
    setPracticeState({ status: "processing" });

    const gestureEndMs = Date.now();
    const prediction = await vision.stopAndPredict({
      mirrored: true,
      targetGloss: activeSign.gloss,
      captureStartMs,
    });
    const displayReadyMs = Date.now();

    const gestureEndToDisplayMs = Math.max(
      prediction.totalMs,
      displayReadyMs - gestureEndMs,
    );
    latencyTracker.record({
      captureToDisplayMs: displayReadyMs - captureStartMs,
      gestureEndToDisplayMs,
      preprocessMs: prediction.preprocessMs,
      inferenceMs: prediction.inferenceMs,
      previewFps: prediction.previewFps || previewFps,
      runtime: prediction.runtime,
      recordedAt: new Date().toISOString(),
    });

    if (prediction.insufficientSignal) {
      await repo.recordAttemptAndProgress({
        uid: activeUid,
        attempt: {
          attempt_id: createUuidV4(),
          sign_id: activeSign.id,
          lesson_id: lesson?.lesson_id ?? null,
          lesson_revision: lesson ? lockedRevision : null,
          skill: "expressive",
          outcome: "insufficient_signal",
          occurred_at: new Date().toISOString(),
          assisted,
          model_version: lesson?.minimum_model_version ?? "asl-practice-baseline-1",
        },
      });
      setPracticeState({
        status: "insufficient_signal",
        reason: "Chưa thấy đủ hai tay. Lùi máy một chút rồi thử lại.",
      });
      return;
    }

    const matched =
      prediction.label.trim().toLowerCase() ===
      activeSign.gloss.trim().toLowerCase();

    await repo.recordAttemptAndProgress({
      uid: activeUid,
      attempt: {
        attempt_id: createUuidV4(),
        sign_id: activeSign.id,
        lesson_id: lesson?.lesson_id ?? null,
        lesson_revision: lesson ? lockedRevision : null,
        skill: "expressive",
        outcome: matched ? "matched" : "incorrect",
        occurred_at: new Date().toISOString(),
        assisted,
        model_version: lesson?.minimum_model_version ?? "asl-practice-baseline-1",
      },
    });

    if (matched) {
      setPracticeState({
        status: "matched",
        label: prediction.label,
        confidence: prediction.confidence,
        totalMs: gestureEndToDisplayMs,
        runtime: prediction.runtime,
      });
    } else {
      setPracticeState({
        status: "mismatch",
        label: prediction.label,
        confidence: prediction.confidence,
        totalMs: gestureEndToDisplayMs,
        runtime: prediction.runtime,
      });
    }
  };

  const advanceWord = async (outcome: "matched" | "skipped") => {
    if (!activeUid || !activeSign) return;
    stopCameraSafely(null);

    if (!lesson) {
      onExit();
      return;
    }

    const nextPos = position + 1;
    const isDone = nextPos >= lesson.steps.length;

    if (outcome === "skipped") {
      await repo.recordAttemptAndProgress({
        uid: activeUid,
        attempt: {
          attempt_id: createUuidV4(),
          sign_id: activeSign.id,
          lesson_id: lesson.lesson_id,
          lesson_revision: lockedRevision,
          skill: "expressive",
          outcome: "skipped",
          occurred_at: new Date().toISOString(),
          assisted,
          model_version: lesson.minimum_model_version,
        },
        progressUpdate: {
          lessonId: lesson.lesson_id,
          progress: {
            locked_revision: lockedRevision,
            current_position: nextPos,
            status: isDone ? "completed" : "in_progress",
          },
          totalSteps: lesson.steps.length,
        },
      });
    } else {
      await repo.saveProgressOnly(
        activeUid,
        lesson.lesson_id,
        {
          locked_revision: lockedRevision,
          current_position: nextPos,
          status: isDone ? "completed" : "in_progress",
        },
        lesson.steps.length,
      );
    }

    if (isOnline) {
      void syncOutboxNow();
    }

    if (isDone) {
      setCompleted(true);
      return;
    }

    setPosition(nextPos);
    setSubStep("watch");
    setAssisted(false);
    setRecallRevealed(false);
    setQuizFeedback(null);
    setPracticeState({ status: "permission_prompt", notice: null });
  };

  if (loading) {
    return (
      <View style={styles.centerBox}>
        <Text style={styles.mutedText}>Đang tải bài học…</Text>
      </View>
    );
  }

  if (errorMsg || !activeSign) {
    return (
      <View style={styles.centerBox}>
        <Text style={styles.errorText}>
          {errorMsg ?? "Không tìm thấy ký hiệu trong bài học."}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={onExit}
          style={styles.outlineBtn}
        >
          <Text style={styles.outlineBtnText}>Quay lại Học</Text>
        </Pressable>
      </View>
    );
  }

  if (completed && lesson) {
    return (
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.pageTitle}>Hoàn thành bài học!</Text>
          <Text style={styles.bodyText}>
            Bạn đã hoàn tất {lesson.steps.length} ký hiệu trong {lesson.title}{" "}
            (v{lockedRevision}). Kết quả đã được lưu vào SQLite outbox và sẽ
            đồng bộ tự động khi có mạng.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onExit}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Về tab Học</Text>
          </Pressable>
        </View>
      </ScrollView>
    );
  }

  const localVideoUri = localVideoById[activeSign.id] ?? null;
  const primaryRemoteVideo = activeSign.media.find(
    (m) => m.kind === "video" && m.is_primary && !m.revoked_at,
  );
  const videoUri = localVideoUri ?? resolveMobilePlaybackUrl(primaryRemoteVideo, apiBaseUrl);

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            stopCameraSafely(null);
            onExit();
          }}
          style={styles.backBtn}
        >
          <Text style={styles.backBtnText}>‹ Quay lại</Text>
        </Pressable>
        <Text style={styles.topMeta}>
          {lesson
            ? `Từ ${position + 1}/${lesson.steps.length} · v${lockedRevision}`
            : `Luyện từ ${activeSign.gloss.toUpperCase()}`}
        </Text>
      </View>

      {!isOnline ? (
        <View style={styles.offlineBanner}>
          <Text style={styles.offlineBannerText}>
            Đang ngoại tuyến — Vẫn giữ màn hình và lưu lượt luyện vào máy.
          </Text>
        </View>
      ) : null}

      {/* 4-step strip */}
      {lesson ? (
        <View style={styles.stepStrip}>
          {(["watch", "quiz", "recall", "practice"] as const).map((key) => {
            const active = subStep === key;
            return (
              <View
                key={key}
                style={[styles.stepPill, active && styles.stepPillActive]}
              >
                <Text
                  style={[
                    styles.stepPillText,
                    active && styles.stepPillTextActive,
                  ]}
                >
                  {STEP_LABELS[key]}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Responsive Split for Landscape / Portrait */}
      <View style={isLandscape ? styles.landscapeRow : styles.portraitCol}>
        <View style={isLandscape ? styles.landscapeHalf : undefined}>
          {subStep === "recall" && !recallRevealed ? (
            <View style={styles.hiddenRecallBox}>
              <Text style={styles.hiddenRecallTitle}>Đã ẩn video mẫu</Text>
              <Text style={styles.hiddenRecallBody}>
                Hãy tự nhớ lại ký hiệu cho nghĩa &ldquo;{activeSign.meaning_vi}
                &rdquo;.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setAssisted(true);
                  setRecallRevealed(true);
                }}
                style={styles.outlineDarkBtn}
              >
                <Text style={styles.outlineDarkBtnText}>
                  Xem lại mẫu (gợi ý)
                </Text>
              </Pressable>
            </View>
          ) : (
            <VideoPlayerBox
              gloss={subStep === "quiz" ? "?" : activeSign.gloss}
              meaningVi={
                subStep === "quiz" ? "Chọn nghĩa ở bên dưới" : activeSign.meaning_vi
              }
              videoUri={videoUri}
            />
          )}
        </View>

        <View
          style={[styles.card, isLandscape ? styles.landscapeHalf : undefined]}
        >
          {subStep === "watch" ? (
            <View style={styles.stepBlock}>
              <Text style={styles.sectionTitle}>
                {activeSign.gloss.toUpperCase()} — {activeSign.meaning_vi}
              </Text>
              <Text style={styles.bodyText}>
                {activeSign.instructions_vi ||
                  "Quan sát chuyển động bàn tay ở tốc độ 1.0× và 0.5×."}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setSubStep("quiz")}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Tiếp theo: Chọn nghĩa</Text>
              </Pressable>
            </View>
          ) : null}

          {subStep === "quiz" ? (
            <View style={styles.stepBlock}>
              <Text style={styles.sectionTitle}>Ký hiệu có nghĩa là gì?</Text>
              {quizOptions.map((opt) => (
                <Pressable
                  key={opt.id}
                  accessibilityRole="button"
                  onPress={() => void handleSelectQuiz(opt)}
                  style={styles.optionBtn}
                >
                  <Text style={styles.optionText}>{opt.meaning_vi}</Text>
                </Pressable>
              ))}
              {quizFeedback ? (
                <View
                  style={
                    quizFeedback.ok ? styles.successBanner : styles.errorBanner
                  }
                >
                  <Text
                    style={
                      quizFeedback.ok ? styles.successText : styles.errorText
                    }
                  >
                    {quizFeedback.text}
                  </Text>
                </View>
              ) : null}
              {quizFeedback?.ok ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setSubStep("recall")}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryBtnText}>
                    Tiếp theo: Ẩn mẫu và tự nhớ
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {subStep === "recall" ? (
            <View style={styles.stepBlock}>
              <Text style={styles.sectionTitle}>
                Tự nhớ: &ldquo;{activeSign.meaning_vi}&rdquo;
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => setSubStep("practice")}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>
                  Tiếp theo: Mở camera luyện
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void advanceWord("skipped")}
                style={styles.outlineBtn}
              >
                <Text style={styles.outlineBtnText}>
                  Bỏ qua camera — Hoàn tất phần Hiểu
                </Text>
              </Pressable>
            </View>
          ) : null}

          {subStep === "practice" ? (
            <View style={styles.stepBlock}>
              <Text style={styles.sectionTitle}>
                Luyện camera · {activeSign.gloss.toUpperCase()}
              </Text>
              <Text style={styles.mutedText}>
                Runtime: {loadedRuntime} · FPS: {previewFps.toFixed(1)}
              </Text>

              {practiceState.status === "permission_prompt" ? (
                <View style={styles.stepBlock}>
                  <Text style={styles.bodyText}>
                    Camera chạy trực tiếp trên thiết bị (MediaPipe + LiteRT) và
                    tự dừng khi rời màn hình hoặc app xuống nền.
                  </Text>
                  {practiceState.notice ? (
                    <View style={styles.offlineBanner}>
                      <Text style={styles.offlineBannerText}>
                        {practiceState.notice}
                      </Text>
                    </View>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void handleOpenCamera()}
                    style={styles.primaryBtn}
                  >
                    <Text style={styles.primaryBtnText}>
                      Cho phép &amp; Mở camera
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => void advanceWord("skipped")}
                    style={styles.outlineBtn}
                  >
                    <Text style={styles.outlineBtnText}>
                      Tiếp tục không cần camera
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.stepBlock}>
                  <View style={styles.cameraStage}>
                    {SignBridgeVisionView ? (
                      <SignBridgeVisionView
                        style={styles.cameraView}
                        active={cameraActive}
                        facing="front"
                        onFpsSample={(e) => setPreviewFps(e.nativeEvent.fps)}
                      />
                    ) : (
                      <View style={styles.cameraFallback}>
                        <Text style={styles.cameraFallbackText}>
                          CameraX Preview ({activeSign.gloss.toUpperCase()})
                        </Text>
                      </View>
                    )}
                    {practiceState.status === "recording" ? (
                      <View style={styles.recPill}>
                        <Text style={styles.recPillText}>
                          Đang ghi ·{" "}
                          {(practiceState.elapsedMs / 1000).toFixed(1)}s
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  <View style={styles.cameraControls}>
                    {practiceState.status === "ready" ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void handleStartRecording()}
                        style={styles.primaryBtn}
                      >
                        <Text style={styles.primaryBtnText}>Bắt đầu ghi</Text>
                      </Pressable>
                    ) : null}
                    {practiceState.status === "recording" ? (
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void handleStopAndPredict()}
                        style={styles.primaryBtn}
                      >
                        <Text style={styles.primaryBtnText}>
                          Dừng và chấm
                        </Text>
                      </Pressable>
                    ) : null}
                    {practiceState.status === "processing" ? (
                      <Text style={styles.mutedText}>
                        Đang chạy LiteRT trên thiết bị…
                      </Text>
                    ) : null}
                  </View>

                  {/* Feedback strictly below preview */}
                  {practiceState.status === "matched" ? (
                    <View style={styles.successBanner}>
                      <Text style={styles.successText}>
                        Đã nhận ra {activeSign.gloss.toUpperCase()} (
                        {Math.round(practiceState.confidence * 100)}% ·{" "}
                        {Math.round(practiceState.totalMs)} ms)
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void advanceWord("matched")}
                        style={styles.primaryBtn}
                      >
                        <Text style={styles.primaryBtnText}>Tiếp tục</Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {practiceState.status === "mismatch" ? (
                    <View style={styles.offlineBanner}>
                      <Text style={styles.offlineBannerText}>
                        Chưa nhận ra ký hiệu (gần nhất:{" "}
                        {practiceState.label.toUpperCase()} ·{" "}
                        {Math.round(practiceState.confidence * 100)}%)
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setPracticeState({ status: "ready" })}
                        style={styles.outlineBtn}
                      >
                        <Text style={styles.outlineBtnText}>Thử lại</Text>
                      </Pressable>
                    </View>
                  ) : null}

                  {practiceState.status === "insufficient_signal" ? (
                    <View style={styles.offlineBanner}>
                      <Text style={styles.offlineBannerText}>
                        {practiceState.reason}
                      </Text>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => setPracticeState({ status: "ready" })}
                        style={styles.outlineBtn}
                      >
                        <Text style={styles.outlineBtnText}>Thử lại</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              )}
            </View>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: COLORS.canvas },
  content: { padding: SPACING.base, gap: SPACING.base, paddingBottom: SPACING.xl },
  centerBox: {
    flex: 1,
    backgroundColor: COLORS.canvas,
    justifyContent: "center",
    alignItems: "center",
    padding: SPACING.lg,
    gap: SPACING.base,
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  backBtn: { minHeight: TOUCH_TARGET.minHeight, justifyContent: "center" },
  backBtnText: { ...TYPOGRAPHY.label, color: COLORS.primary },
  topMeta: { ...TYPOGRAPHY.label, color: COLORS.inkMuted },
  stepStrip: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  stepPill: {
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  stepPillActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  stepPillText: { ...TYPOGRAPHY.caption, color: COLORS.inkMuted },
  stepPillTextActive: { color: COLORS.primaryForeground },
  portraitCol: { gap: SPACING.base },
  landscapeRow: { flexDirection: "row", gap: SPACING.base, alignItems: "flex-start" },
  landscapeHalf: { flex: 1 },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.panel,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.base,
  },
  stepBlock: { gap: SPACING.md },
  pageTitle: { ...TYPOGRAPHY.pageTitle, color: COLORS.ink },
  sectionTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  bodyText: { ...TYPOGRAPHY.body, color: COLORS.ink },
  mutedText: { ...TYPOGRAPHY.label, fontWeight: "400", color: COLORS.inkMuted },
  hiddenRecallBox: {
    aspectRatio: 16 / 9,
    borderRadius: RADII.video,
    backgroundColor: COLORS.cameraSurround,
    justifyContent: "center",
    alignItems: "center",
    padding: SPACING.base,
    gap: SPACING.sm,
  },
  hiddenRecallTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.surface },
  hiddenRecallBody: {
    ...TYPOGRAPHY.body,
    color: "rgba(255,255,255,0.85)",
    textAlign: "center",
  },
  outlineDarkBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.4)",
    paddingHorizontal: SPACING.base,
    justifyContent: "center",
  },
  outlineDarkBtnText: { ...TYPOGRAPHY.label, color: COLORS.surface },
  optionBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.base,
    justifyContent: "center",
  },
  optionText: { ...TYPOGRAPHY.body, fontWeight: "600", color: COLORS.ink },
  cameraStage: {
    aspectRatio: 4 / 3,
    borderRadius: RADII.video,
    overflow: "hidden",
    backgroundColor: COLORS.cameraSurround,
  },
  cameraView: { width: "100%", height: "100%" },
  cameraFallback: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: SPACING.base,
  },
  cameraFallbackText: { ...TYPOGRAPHY.label, color: COLORS.surface },
  recPill: {
    position: "absolute",
    top: SPACING.md,
    left: SPACING.md,
    borderRadius: RADII.input,
    backgroundColor: "rgba(20,32,31,0.92)",
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs,
  },
  recPillText: { ...TYPOGRAPHY.caption, color: COLORS.surface },
  cameraControls: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  offlineBanner: {
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: "rgba(120,73,0,0.35)",
    backgroundColor: COLORS.warningBg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  offlineBannerText: { ...TYPOGRAPHY.label, color: COLORS.warning },
  successBanner: {
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: "rgba(23,96,69,0.35)",
    backgroundColor: COLORS.successBg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  successText: { ...TYPOGRAPHY.label, color: COLORS.success },
  errorBanner: {
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: "rgba(161,45,50,0.35)",
    backgroundColor: COLORS.errorBg,
    padding: SPACING.md,
  },
  errorText: { ...TYPOGRAPHY.label, color: COLORS.error },
  primaryBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.base,
    justifyContent: "center",
    alignItems: "center",
  },
  primaryBtnText: { ...TYPOGRAPHY.label, color: COLORS.primaryForeground },
  outlineBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.base,
    justifyContent: "center",
    alignItems: "center",
  },
  outlineBtnText: { ...TYPOGRAPHY.label, color: COLORS.ink },
});

