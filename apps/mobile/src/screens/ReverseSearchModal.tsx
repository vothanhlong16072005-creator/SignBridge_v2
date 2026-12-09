import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useMobile } from "@/app/MobileContext";
import { resolveMobilePlaybackUrl } from "@/lib/media-url";
import {
  bindCameraAppStateCleanup,
  createOfflineVisionController,
} from "@/inference/offline-vision";
import {
  checkReverseSearchEligibility,
  executeReverseSearch,
  grantReverseLandmarksConsent,
  submitReverseFeedbackOnce,
  type MobileReverseCandidate,
} from "@/inference/reverse-search-service";
import { VideoPlayerBox } from "@/screens/VideoPlayerBox";
import { COLORS, RADII, SPACING, TOUCH_TARGET, TYPOGRAPHY } from "@/styles/tokens";
import { SignBridgeVisionView } from "../../modules/signbridge-vision/src";

type ModalStage =
  | { status: "checking" }
  | { status: "offline"; message: string }
  | { status: "needs_consent"; termsVersion: string; notice: string | null }
  | { status: "camera_prompt"; notice: string | null }
  | { status: "camera_ready" }
  | { status: "recording"; elapsedMs: number; startedAtMs: number }
  | { status: "searching" }
  | {
      status: "results";
      requestId: string;
      candidates: MobileReverseCandidate[];
      savedIds: Set<string>;
      feedbackChoice: string | null | undefined;
      feedbackNotice: string | null;
    }
  | { status: "insufficient_signal"; reason: string }
  | { status: "error"; message: string };

export function ReverseSearchModal({
  onClose,
  onSelectSignDetail,
}: {
  onClose: () => void;
  onSelectSignDetail: (signId: string) => void;
}) {
  const { apiBaseUrl, client, isOnline } = useMobile();
  const [stage, setStage] = useState<ModalStage>({ status: "checking" });
  const [cameraActive, setCameraActive] = useState(false);
  const [previewFps, setPreviewFps] = useState(0);
  const [grantBusy, setGrantBusy] = useState(false);

  const vision = useMemo(() => createOfflineVisionController(), []);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const submittedRequestIds = useRef(new Set<string>());

  const stopCameraSafely = useCallback(
    (notice: string | null = null) => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setCameraActive(false);
      void vision.stopSession();
      if (notice) {
        setStage((prev) =>
          prev.status === "camera_ready" ||
          prev.status === "recording" ||
          prev.status === "searching"
            ? { status: "camera_prompt", notice }
            : prev,
        );
      }
    },
    [vision],
  );

  useEffect(() => {
    const unbind = bindCameraAppStateCleanup(AppState, () => {
      stopCameraSafely(
        "Ứng dụng vừa xuống nền nên CameraX đã dừng ngay để bảo vệ quyền riêng tư.",
      );
    });
    return () => {
      unbind();
      stopCameraSafely(null);
    };
  }, [stopCameraSafely]);

  const checkEligibility = useCallback(async () => {
    setStage({ status: "checking" });
    try {
      const eligibility = await checkReverseSearchEligibility({
        isOnline,
        client,
      });
      if (eligibility.status === "offline") {
        setStage({ status: "offline", message: eligibility.message });
      } else if (eligibility.status === "needs_consent") {
        setStage({
          status: "needs_consent",
          termsVersion: eligibility.termsVersion,
          notice: null,
        });
      } else {
        setStage({ status: "camera_prompt", notice: null });
      }
    } catch {
      setStage({
        status: "error",
        message: "Không thể kiểm tra quyền tra ngược. Vui lòng thử lại.",
      });
    }
  }, [client, isOnline]);

  useEffect(() => {
    void checkEligibility();
  }, [checkEligibility]);

  const handleAcceptConsent = async (termsVersion: string) => {
    if (grantBusy) return;
    setGrantBusy(true);
    try {
      const res = await grantReverseLandmarksConsent({ client, termsVersion });
      if (res.ok) {
        setStage({ status: "camera_prompt", notice: null });
      } else {
        setStage({
          status: "needs_consent",
          termsVersion: res.termsChangedTo ?? termsVersion,
          notice: res.message,
        });
      }
    } finally {
      setGrantBusy(false);
    }
  };

  const handleOpenCamera = async () => {
    if (!isOnline) {
      setStage({
        status: "offline",
        message: "Tra ngược yêu cầu kết nối mạng. Vui lòng tắt chế độ máy bay.",
      });
      return;
    }

    if (Platform.OS === "android") {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        setStage({
          status: "camera_prompt",
          notice:
            "Chưa có quyền camera. Bạn vẫn có thể tra từ điển bằng chữ bình thường.",
        });
        return;
      }
    }
    setCameraActive(true);
    await vision.startSession();
    setStage({ status: "camera_ready" });
  };

  const handleStartRecording = async () => {
    const startedAtMs = Date.now();
    await vision.startCapture();
    setStage({ status: "recording", startedAtMs, elapsedMs: 0 });
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setStage((prev) =>
        prev.status === "recording"
          ? { ...prev, elapsedMs: Date.now() - prev.startedAtMs }
          : prev,
      );
    }, 200);
  };

  const handleCancelRecording = () => {
    stopCameraSafely("Đã hủy lượt ghi và dừng CameraX an toàn.");
  };

  const handleStopAndSearch = async () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setStage({ status: "searching" });
    const extracted = await vision.stopAndExtractLandmarks({ mirrored: true });
    const outcome = await executeReverseSearch({
      isOnline,
      client,
      landmarks: extracted.landmarks,
    });

    if (outcome.status === "offline") {
      stopCameraSafely(null);
      setStage({ status: "offline", message: outcome.message });
    } else if (outcome.status === "needs_consent") {
      stopCameraSafely(null);
      setStage({
        status: "needs_consent",
        termsVersion: "v1",
        notice: outcome.message,
      });
    } else if (outcome.status === "insufficient_signal") {
      setStage({ status: "insufficient_signal", reason: outcome.reason });
    } else if (outcome.status === "error") {
      setStage({ status: "error", message: outcome.message });
    } else {
      setStage({
        status: "results",
        requestId: outcome.requestId,
        candidates: outcome.candidates,
        savedIds: new Set(outcome.savedIds),
        feedbackChoice: undefined,
        feedbackNotice: null,
      });
    }
  };

  const handleToggleSave = async (signId: string) => {
    if (stage.status !== "results" || !isOnline) return;
    const isSaved = stage.savedIds.has(signId);
    if (isSaved) {
      await client.unsaveSign(signId);
    } else {
      await client.saveSign(signId);
    }
    setStage((prev) => {
      if (prev.status !== "results") return prev;
      const next = new Set(prev.savedIds);
      if (isSaved) next.delete(signId);
      else next.add(signId);
      return { ...prev, savedIds: next };
    });
  };

  const handleFeedback = async (selectedSignId: string | null) => {
    if (stage.status !== "results" || stage.feedbackChoice !== undefined) return;
    const requestId = stage.requestId;
    const res = await submitReverseFeedbackOnce({
      client,
      requestId,
      selectedSignId,
      submittedRequestIds: submittedRequestIds.current,
    });
    setStage((prev) => {
      if (prev.status !== "results" || prev.requestId !== requestId) return prev;
      if (res.ok) {
        return {
          ...prev,
          feedbackChoice: selectedSignId,
          feedbackNotice:
            selectedSignId === null
              ? "Đã ghi nhận: Không có từ phù hợp."
              : "Đã ghi nhận lựa chọn ký hiệu của bạn.",
        };
      }
      return { ...prev, feedbackNotice: res.message };
    });
  };

  const isCameraStage =
    stage.status === "camera_ready" ||
    stage.status === "recording" ||
    stage.status === "searching" ||
    stage.status === "results" ||
    stage.status === "insufficient_signal" ||
    stage.status === "error";

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            stopCameraSafely(null);
            onClose();
          }}
          style={styles.backBtn}
        >
          <Text style={styles.backBtnText}>‹ Đóng tra ngược</Text>
        </Pressable>
        <Text style={styles.topMeta}>FPS: {previewFps.toFixed(1)}</Text>
      </View>

      <Text style={styles.pageTitle}>Tra ngược ký hiệu</Text>

      {stage.status === "checking" ? (
        <View style={styles.card}>
          <Text style={styles.mutedText}>
            Đang kiểm tra kết nối và quyền gửi tọa độ…
          </Text>
        </View>
      ) : null}

      {stage.status === "offline" ? (
        <View style={styles.warningCard}>
          <Text style={styles.warningTitle}>Đang ngoại tuyến / Chế độ máy bay</Text>
          <Text style={styles.bodyText}>{stage.message}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void checkEligibility()}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Kiểm tra lại mạng</Text>
          </Pressable>
        </View>
      ) : null}

      {stage.status === "needs_consent" ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>
            Xác nhận quyền gửi tọa độ (landmarks)
          </Text>
          <Text style={styles.bodyText}>
            Khi bạn chủ động bấm tra ngược, ứng dụng chỉ trích xuất và gửi chuỗi
            tọa độ bàn tay/cơ thể lên máy chủ. Không lưu hay tải video thô.
          </Text>
          {stage.notice ? (
            <View style={styles.warningCard}>
              <Text style={styles.warningTitle}>{stage.notice}</Text>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={grantBusy}
            onPress={() => void handleAcceptConsent(stage.termsVersion)}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>
              {grantBusy
                ? "Đang lưu…"
                : `Đồng ý & bật tra ngược (${stage.termsVersion})`}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              stopCameraSafely(null);
              onClose();
            }}
            style={styles.outlineBtn}
          >
            <Text style={styles.outlineBtnText}>
              Từ chối, quay lại tra bằng chữ
            </Text>
          </Pressable>
        </View>
      ) : null}

      {stage.status === "camera_prompt" ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Mở CameraX để tra ngược</Text>
          <Text style={styles.bodyText}>
            Chỉ gửi tọa độ landmark của lượt bạn ghi. CameraX tự tắt ngay khi
            đóng màn hình hoặc app xuống nền.
          </Text>
          {stage.notice ? (
            <View style={styles.warningCard}>
              <Text style={styles.warningTitle}>{stage.notice}</Text>
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => void handleOpenCamera()}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryBtnText}>Cho phép &amp; Mở camera</Text>
          </Pressable>
        </View>
      ) : null}

      {isCameraStage ? (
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
                  CameraX Preview (Tra ngược)
                </Text>
              </View>
            )}
            {stage.status === "recording" ? (
              <View style={styles.recPill}>
                <Text style={styles.recPillText}>
                  Đang ghi · {(stage.elapsedMs / 1000).toFixed(1)}s
                </Text>
              </View>
            ) : null}
          </View>

          <View style={styles.cameraControls}>
            {stage.status === "camera_ready" ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleStartRecording()}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Bắt đầu ghi</Text>
              </Pressable>
            ) : null}

            {stage.status === "recording" ? (
              <>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void handleStopAndSearch()}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryBtnText}>Dừng &amp; Tra ngược</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={handleCancelRecording}
                  style={styles.outlineBtn}
                >
                  <Text style={styles.outlineBtnText}>Hủy</Text>
                </Pressable>
              </>
            ) : null}

            {stage.status === "searching" ? (
              <Text style={styles.mutedText}>Đang đối chiếu tọa độ ký hiệu…</Text>
            ) : null}

            {(stage.status === "results" ||
              stage.status === "insufficient_signal" ||
              stage.status === "error") ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setStage({ status: "camera_ready" })}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Ghi lượt khác</Text>
              </Pressable>
            ) : null}
          </View>

          {stage.status === "insufficient_signal" ? (
            <View style={styles.warningCard}>
              <Text style={styles.warningTitle}>{stage.reason}</Text>
            </View>
          ) : null}

          {stage.status === "error" ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{stage.message}</Text>
            </View>
          ) : null}

          {stage.status === "results" ? (
            <View style={styles.stepBlock}>
              <Text style={styles.sectionTitle}>
                Tối đa {stage.candidates.length} ứng viên phù hợp
              </Text>
              {stage.feedbackNotice ? (
                <View style={styles.successCard}>
                  <Text style={styles.successText}>{stage.feedbackNotice}</Text>
                </View>
              ) : null}
              {stage.candidates.map((cand, index) => {
                const isSaved = stage.savedIds.has(cand.sign.id);
                const primaryVideo = cand.sign.media.find(
                  (m) => m.kind === "video" && m.is_primary && !m.revoked_at,
                );
                const locked = stage.feedbackChoice !== undefined;
                const isSelected = stage.feedbackChoice === cand.sign.id;

                return (
                  <View key={cand.sign.id} style={styles.card}>
                    <Text style={styles.kicker}>
                      Ứng viên #{index + 1} · {Math.round(cand.score * 100)}%
                    </Text>
                    <Text style={styles.sectionTitle}>
                      {cand.sign.gloss.toUpperCase()} — {cand.sign.meaning_vi}
                    </Text>
                    <VideoPlayerBox
                      gloss={cand.sign.gloss}
                      meaningVi={cand.sign.meaning_vi}
                      videoUri={resolveMobilePlaybackUrl(primaryVideo, apiBaseUrl)}
                      offlineLabel="Video đối chiếu"
                    />
                    <View style={styles.actionRow}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={locked}
                        onPress={() => void handleFeedback(cand.sign.id)}
                        style={[
                          styles.primaryBtn,
                          locked && styles.btnDisabled,
                        ]}
                      >
                        <Text style={styles.primaryBtnText}>
                          {isSelected ? "Đã chọn từ này" : "Chọn từ này"}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void handleToggleSave(cand.sign.id)}
                        style={styles.outlineBtn}
                      >
                        <Text style={styles.outlineBtnText}>
                          {isSaved ? "Đã lưu" : "Lưu từ"}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          stopCameraSafely(null);
                          onSelectSignDetail(cand.sign.id);
                        }}
                        style={styles.outlineBtn}
                      >
                        <Text style={styles.outlineBtnText}>Chi tiết</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}

              <Pressable
                accessibilityRole="button"
                disabled={stage.feedbackChoice !== undefined}
                onPress={() => void handleFeedback(null)}
                style={[
                  styles.outlineBtn,
                  stage.feedbackChoice !== undefined && styles.btnDisabled,
                ]}
              >
                <Text style={styles.outlineBtnText}>
                  {stage.feedbackChoice === null
                    ? "Đã báo: Không có từ phù hợp"
                    : "Không có từ phù hợp"}
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: COLORS.canvas },
  content: { padding: SPACING.base, gap: SPACING.base, paddingBottom: SPACING.xl },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  backBtn: { minHeight: TOUCH_TARGET.minHeight, justifyContent: "center" },
  backBtnText: { ...TYPOGRAPHY.label, color: COLORS.primary },
  topMeta: { ...TYPOGRAPHY.caption, color: COLORS.inkMuted },
  kicker: { ...TYPOGRAPHY.label, color: COLORS.primary },
  pageTitle: { ...TYPOGRAPHY.pageTitle, color: COLORS.ink },
  sectionTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  bodyText: { ...TYPOGRAPHY.body, color: COLORS.ink },
  mutedText: { ...TYPOGRAPHY.label, color: COLORS.inkMuted },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.panel,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.base,
    gap: SPACING.md,
  },
  stepBlock: { gap: SPACING.md },
  warningCard: {
    backgroundColor: COLORS.warningBg,
    borderRadius: RADII.input,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  warningTitle: { ...TYPOGRAPHY.label, color: COLORS.warning },
  errorCard: {
    backgroundColor: COLORS.errorBg,
    borderRadius: RADII.input,
    padding: SPACING.md,
  },
  errorText: { ...TYPOGRAPHY.label, color: COLORS.error },
  successCard: {
    backgroundColor: COLORS.successBg,
    borderRadius: RADII.input,
    padding: SPACING.md,
  },
  successText: { ...TYPOGRAPHY.label, color: COLORS.success },
  cameraStage: {
    aspectRatio: 4 / 3,
    width: "100%",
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
    top: SPACING.sm,
    left: SPACING.sm,
    borderRadius: RADII.input,
    backgroundColor: "rgba(20, 32, 31, 0.92)",
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  recPillText: { ...TYPOGRAPHY.caption, color: COLORS.surface },
  cameraControls: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  primaryBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    minWidth: TOUCH_TARGET.minWidth,
    borderRadius: RADII.input,
    backgroundColor: COLORS.primary,
    paddingHorizontal: SPACING.base,
    justifyContent: "center",
    alignItems: "center",
  },
  primaryBtnText: { ...TYPOGRAPHY.label, color: COLORS.primaryForeground },
  outlineBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    minWidth: TOUCH_TARGET.minWidth,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.base,
    justifyContent: "center",
    alignItems: "center",
  },
  outlineBtnText: { ...TYPOGRAPHY.label, color: COLORS.ink },
  btnDisabled: { opacity: 0.55 },
});
