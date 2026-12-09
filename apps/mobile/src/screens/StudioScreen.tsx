import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AppState,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import { useMobile } from "@/app/MobileContext";
import {
  bindCameraAppStateCleanup,
  createOfflineVisionController,
} from "@/inference/offline-vision";
import { runFingerspelling } from "@/inference/fingerspelling-service";
import {
  composeStudioSentence,
  matchTextToSignSequence,
  type MobileTextToSignItem,
  type StudioComposeOutcome,
} from "@/inference/studio-service";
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
  type TokenStabilizerState,
} from "@/inference/token-stabilizer";
import { VideoPlayerBox } from "@/screens/VideoPlayerBox";
import { resolveMobilePlaybackUrl } from "@/lib/media-url";
import { COLORS, RADII, SPACING, TOUCH_TARGET, TYPOGRAPHY } from "@/styles/tokens";
import { SignBridgeVisionView } from "../../modules/signbridge-vision/src";

type SignSummary = z.infer<typeof contracts.signSummary>;
type SignDetail = z.infer<typeof contracts.signDetail>;
type RenderVideoResult = z.infer<typeof contracts.renderVideoResult>;
type StudioMode = "sign-to-sentence" | "text-to-sign";

export function StudioScreen({
  onOpenLiveRoom,
}: {
  onOpenLiveRoom?: () => void;
} = {}) {
  const { activeUid, apiBaseUrl, client, repo, isOnline } = useMobile();
  const [mode, setMode] = useState<StudioMode>("sign-to-sentence");
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraBusy, setCameraBusy] = useState(false);
  const [previewFps, setPreviewFps] = useState(0);
  const [cameraNotice, setCameraNotice] = useState<string | null>(null);

  const [stabilizer, setStabilizer] = useState<TokenStabilizerState>(
    INITIAL_TOKEN_STABILIZER_STATE,
  );
  const [manualToken, setManualToken] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");

  const [locale, setLocale] = useState<"vi" | "en">("vi");
  const [preserveNegation, setPreserveNegation] = useState(true);
  const [composing, setComposing] = useState(false);
  const [composeResult, setComposeResult] =
    useState<StudioComposeOutcome | null>(null);
  const [sentenceConfirmed, setSentenceConfirmed] = useState(false);
  const [speechNotice, setSpeechNotice] = useState<string | null>(null);

  // Văn bản -> Video state
  const [catalog, setCatalog] = useState<SignSummary[]>([]);
  const [localVideoById, setLocalVideoById] = useState<
    Record<string, string | null>
  >({});
  const [textInput, setTextInput] = useState("");
  const [sequence, setSequence] = useState<MobileTextToSignItem[]>([]);
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [activeSignDetail, setActiveSignDetail] = useState<SignDetail | null>(
    null,
  );
  const [renderingLong, setRenderingLong] = useState(false);
  const [renderedVideo, setRenderedVideo] = useState<RenderVideoResult | null>(
    null,
  );
  const [renderNotice, setRenderNotice] = useState<string | null>(null);

  const vision = useMemo(() => createOfflineVisionController(), []);

  const stopCameraSafely = useCallback(
    (notice: string | null = null) => {
      setCameraActive(false);
      void vision.stopSession();
      if (notice) {
        setCameraNotice(notice);
      }
    },
    [vision],
  );

  useEffect(() => {
    const unbind = bindCameraAppStateCleanup(AppState, () => {
      stopCameraSafely(
        "Ứng dụng vừa xuống nền nên CameraX Studio đã tự động dừng.",
      );
    });
    return () => {
      unbind();
      stopCameraSafely(null);
    };
  }, [stopCameraSafely]);

  useEffect(() => {
    if (!cameraActive) return;
    const interval = setInterval(() => {
      setStabilizer((prev) =>
        observePauseOrNoHands(prev, Date.now(), DEFAULT_STABILIZER_CONFIG),
      );
    }, 200);
    return () => clearInterval(interval);
  }, [cameraActive]);

  // Load local + online catalog for Văn bản -> Video
  useEffect(() => {
    let active = true;
    void (async () => {
      const mergedMap = new Map<string, SignSummary>();
      const videoMap: Record<string, string | null> = {};

      if (activeUid) {
        const localSigns = await repo.listSigns(activeUid);
        for (const entry of localSigns) {
          mergedMap.set(entry.sign.id, entry.sign);
          videoMap[entry.sign.id] = entry.localVideoUri;
        }
      }

      if (isOnline) {
        const remote = await client
          .signs({ limit: 50 })
          .catch(() => ({ items: [] as SignSummary[] }));
        for (const item of remote.items) {
          if (!mergedMap.has(item.id)) {
            mergedMap.set(item.id, item);
          }
        }
      }

      if (active) {
        setCatalog(Array.from(mergedMap.values()));
        setLocalVideoById(videoMap);
      }
    })();

    return () => {
      active = false;
    };
  }, [activeUid, client, isOnline, repo]);

  const matchedItems = useMemo(
    () => sequence.filter((item) => !item.missing && item.matchedSign !== null),
    [sequence],
  );
  const currentMatch = matchedItems[activeMatchIdx] ?? null;

  useEffect(() => {
    const signId = currentMatch?.matchedSign?.id;
    if (!signId || !isOnline) {
      setActiveSignDetail(null);
      return;
    }
    let active = true;
    void client
      .sign(signId)
      .then((detail) => {
        if (active) setActiveSignDetail(detail);
      })
      .catch(() => {
        if (active) setActiveSignDetail(null);
      });
    return () => {
      active = false;
    };
  }, [client, currentMatch?.matchedSign?.id, isOnline]);

  const handleSwitchMode = (nextMode: StudioMode) => {
    if (nextMode !== "sign-to-sentence" && cameraActive) {
      stopCameraSafely("Đã tắt CameraX khi chuyển sang Văn bản → Video.");
    }
    setMode(nextMode);
  };

  const handleOpenCamera = async () => {
    if (Platform.OS === "android") {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.CAMERA,
      );
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
        setCameraNotice(
          "Chưa có quyền camera. Bạn vẫn có thể thêm và sửa token thủ công bên dưới.",
        );
        return;
      }
    }
    setCameraNotice(null);
    setCameraActive(true);
    await vision.startSession();
  };

  const handleCaptureSign = async () => {
    if (!cameraActive || cameraBusy) return;
    setCameraBusy(true);
    try {
      await vision.startCapture();
      const pred = await vision.stopAndPredict({
        mirrored: true,
        targetGloss: "",
        captureStartMs: Date.now(),
      });
      if (!pred.insufficientSignal && pred.label) {
        setStabilizer((prev) =>
          observePrediction(
            prev,
            {
              gloss: pred.label,
              confidence: pred.confidence,
              timestampMs: Date.now(),
            },
            DEFAULT_STABILIZER_CONFIG,
          ),
        );
      } else {
        setCameraNotice(
          "Chưa thấy đủ tín hiệu hai tay. Thử lại hoặc thêm token thủ công.",
        );
      }
    } finally {
      setCameraBusy(false);
    }
  };

  const handleCaptureFingerspelling = async () => {
    if (!cameraActive || cameraBusy) return;
    setCameraBusy(true);
    try {
      await vision.startCapture();
      const extracted = await vision.stopAndExtractLandmarks({ mirrored: true });
      const outcome = await runFingerspelling({
        client,
        isOnline,
        landmarks: extracted.landmarks,
      });
      if (outcome.status === "matched") {
        const fsToken = `FS:${outcome.text}`;
        setStabilizer((prev) =>
          insertToken(prev, fsToken, undefined, DEFAULT_STABILIZER_CONFIG),
        );
        setCameraNotice(`Đã giải mã đánh vần ${fsToken}.`);
      } else {
        setCameraNotice(outcome.message);
      }
    } finally {
      setCameraBusy(false);
    }
  };

  const handleCompose = async () => {
    const tokens = stabilizer.committed.map((t) => t.gloss);
    if (tokens.length === 0 || composing) return;
    setComposing(true);
    setSentenceConfirmed(false);
    setSpeechNotice(null);
    try {
      const outcome = await composeStudioSentence({
        client,
        isOnline,
        tokens,
        locale,
        preserveNegation,
      });
      setComposeResult(outcome);
    } finally {
      setComposing(false);
    }
  };

  const handleGenerateTextToSign = () => {
    const next = matchTextToSignSequence(textInput, catalog);
    setSequence(next);
    setActiveMatchIdx(0);
    setRenderNotice(null);
  };

  const handleRenderLongVideo = async () => {
    if (!isOnline || !textInput.trim() || renderingLong) {
      if (!isOnline) {
        setRenderNotice("Ghép 1 video dài cần kết nối mạng. Bạn vẫn có thể xem chuỗi từ ngoại tuyến bên dưới.");
      }
      return;
    }
    setRenderingLong(true);
    setRenderNotice(null);
    try {
      const res = await client.renderStudioVideo({
        text: textInput.trim(),
        locale: "vi",
        fallback_fingerspell: true,
        speed: 1,
      });
      setRenderedVideo(res);
    } catch {
      setRenderNotice("Chưa tạo được video ghép liền mạch. Thử xem từng ký hiệu bên dưới.");
      handleGenerateTextToSign();
    } finally {
      setRenderingLong(false);
    }
  };

  const currentLocalVideo = currentMatch?.matchedSign
    ? localVideoById[currentMatch.matchedSign.id] ?? null
    : null;
  const currentRemoteVideo = activeSignDetail?.media.find(
    (m) => m.kind === "video" && m.is_primary && !m.revoked_at,
  );

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.rowBetween}>
        <View>
          <Text style={styles.kicker}>Studio hai chiều</Text>
          <Text style={styles.pageTitle}>Studio Ký hiệu</Text>
        </View>
        {onOpenLiveRoom ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (cameraActive) {
                stopCameraSafely("Đã tắt camera Studio khi mở Phòng 1-1.");
              }
              onOpenLiveRoom();
            }}
            style={styles.outlineBtn}
          >
            <Text style={styles.outlineBtnText}>Phòng 1-1</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Mode Switch Tabs */}
      <View style={styles.modeRow}>
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === "sign-to-sentence" }}
          onPress={() => handleSwitchMode("sign-to-sentence")}
          style={[
            styles.modeBtn,
            mode === "sign-to-sentence" && styles.modeBtnActive,
          ]}
        >
          <Text
            style={[
              styles.modeText,
              mode === "sign-to-sentence" && styles.modeTextActive,
            ]}
          >
            Ký hiệu → Câu
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === "text-to-sign" }}
          onPress={() => handleSwitchMode("text-to-sign")}
          style={[
            styles.modeBtn,
            mode === "text-to-sign" && styles.modeBtnActive,
          ]}
        >
          <Text
            style={[
              styles.modeText,
              mode === "text-to-sign" && styles.modeTextActive,
            ]}
          >
            Văn bản → Video
          </Text>
        </Pressable>
      </View>

      {mode === "sign-to-sentence" ? (
        <View style={styles.sectionGap}>
          {/* TOP: Camera Section (Phone vertical layout: Camera trên, Dải token dưới) */}
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>Camera ký hiệu</Text>
              <Text style={styles.captionText}>
                FPS: {previewFps.toFixed(1)}
              </Text>
            </View>

            {cameraNotice ? (
              <View style={styles.warningBox}>
                <Text style={styles.warningText}>{cameraNotice}</Text>
              </View>
            ) : null}

            {!cameraActive ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleOpenCamera()}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>Mở camera Studio</Text>
              </Pressable>
            ) : (
              <View style={styles.sectionGap}>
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
                        CameraX Studio Preview
                      </Text>
                    </View>
                  )}
                </View>

                <View style={styles.actionRow}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={cameraBusy}
                    onPress={() => void handleCaptureSign()}
                    style={styles.primaryBtn}
                  >
                    <Text style={styles.primaryBtnText}>
                      {cameraBusy ? "Đang nhận…" : "Nhận 1 ký hiệu"}
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    disabled={cameraBusy}
                    onPress={() => void handleCaptureFingerspelling()}
                    style={styles.outlineBtn}
                  >
                    <Text style={styles.outlineBtnText}>Đánh vần (FS:)</Text>
                  </Pressable>

                  {stabilizer.provisional ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        setStabilizer((prev) =>
                          commitProvisionalNow(
                            prev,
                            Date.now(),
                            DEFAULT_STABILIZER_CONFIG,
                          ),
                        )
                      }
                      style={styles.outlineBtn}
                    >
                      <Text style={styles.outlineBtnText}>Chốt token tạm</Text>
                    </Pressable>
                  ) : null}

                  {stabilizer.lastCommittedGloss &&
                  !stabilizer.releaseReadyForRepeat ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() =>
                        setStabilizer((prev) =>
                          observePauseOrNoHands(
                            prev,
                            Date.now() +
                              DEFAULT_STABILIZER_CONFIG.releaseWindowMs +
                              100,
                            DEFAULT_STABILIZER_CONFIG,
                          ),
                        )
                      }
                      style={styles.outlineBtn}
                    >
                      <Text style={styles.outlineBtnText}>
                        Buông tay (lặp từ)
                      </Text>
                    </Pressable>
                  ) : null}

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => stopCameraSafely("Đã tắt camera Studio.")}
                    style={styles.outlineBtn}
                  >
                    <Text style={styles.outlineBtnText}>Tắt camera</Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>

          {/* BOTTOM: Token Strip & LLM Compose */}
          <View style={styles.card}>
            <Text style={styles.captionText}>TOKEN TẠM (ĐANG GIỮ TAY)</Text>
            {stabilizer.provisional ? (
              <View style={styles.provisionalRow}>
                <Text style={styles.provisionalBadge}>
                  {stabilizer.provisional.gloss} (
                  {Math.round(stabilizer.provisional.confidence * 100)}%)
                </Text>
              </View>
            ) : (
              <Text style={styles.mutedText}>
                Chưa có token tạm. Nghỉ tay để tự chốt hoặc thêm thủ công.
              </Text>
            )}

            <View style={styles.rowBetween}>
              <Text style={styles.sectionTitle}>
                Dải token đã chốt ({stabilizer.committed.length}/64)
              </Text>
              {stabilizer.committed.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setStabilizer((prev) => clearAllTokens(prev));
                    setComposeResult(null);
                  }}
                  style={styles.dangerOutlineBtn}
                >
                  <Text style={styles.dangerText}>Xóa tất cả</Text>
                </Pressable>
              ) : null}
            </View>

            {stabilizer.committed.map((tok, idx) => (
              <View key={tok.id} style={styles.tokenRow}>
                {editingId === tok.id ? (
                  <View style={styles.editRow}>
                    <TextInput
                      accessibilityLabel={`Sửa token ${idx + 1}`}
                      value={editingText}
                      onChangeText={setEditingText}
                      style={styles.inlineInput}
                    />
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        setStabilizer((prev) =>
                          editToken(prev, tok.id, editingText),
                        );
                        setEditingId(null);
                      }}
                      style={styles.primaryBtn}
                    >
                      <Text style={styles.primaryBtnText}>Lưu</Text>
                    </Pressable>
                  </View>
                ) : (
                  <>
                    <Text style={styles.tokenLabel}>
                      #{idx + 1} · {tok.gloss}
                    </Text>
                    <View style={styles.actionRow}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => {
                          setEditingId(tok.id);
                          setEditingText(tok.gloss);
                        }}
                        style={styles.outlineBtn}
                      >
                        <Text style={styles.outlineBtnText}>Sửa</Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() =>
                          setStabilizer((prev) => removeToken(prev, tok.id))
                        }
                        style={styles.dangerOutlineBtn}
                      >
                        <Text style={styles.dangerText}>Xóa</Text>
                      </Pressable>
                    </View>
                  </>
                )}
              </View>
            ))}

            <View style={styles.editRow}>
              <TextInput
                accessibilityLabel="Thêm token thủ công"
                value={manualToken}
                onChangeText={setManualToken}
                placeholder="WATER, NOT, MINH..."
                placeholderTextColor={COLORS.inkMuted}
                style={styles.inlineInput}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (!manualToken.trim()) return;
                  setStabilizer((prev) =>
                    insertToken(
                      prev,
                      manualToken,
                      undefined,
                      DEFAULT_STABILIZER_CONFIG,
                    ),
                  );
                  setManualToken("");
                }}
                style={styles.outlineBtn}
              >
                <Text style={styles.outlineBtnText}>Chèn</Text>
              </Pressable>
            </View>
          </View>

          {/* Separate LLM Suggestion Card */}
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>
              Gợi ý câu LLM (tách biệt với token gốc)
            </Text>

            <View style={styles.actionRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  setLocale((prev) => (prev === "vi" ? "en" : "vi"))
                }
                style={styles.outlineBtn}
              >
                <Text style={styles.outlineBtnText}>
                  Ngôn ngữ: {locale.toUpperCase()}
                </Text>
              </Pressable>

              <View style={styles.switchWrap}>
                <Text style={styles.bodyText}>Giữ phủ định</Text>
                <Switch
                  accessibilityLabel="Giữ nguyên phủ định và nghi vấn"
                  value={preserveNegation}
                  onValueChange={setPreserveNegation}
                />
              </View>
            </View>

            <Pressable
              accessibilityRole="button"
              disabled={stabilizer.committed.length === 0 || composing}
              onPress={() => void handleCompose()}
              style={[
                styles.primaryBtn,
                (stabilizer.committed.length === 0 || composing) &&
                  styles.btnDisabled,
              ]}
            >
              <Text style={styles.primaryBtnText}>
                {composing ? "Đang gợi ý…" : "Gợi ý câu"}
              </Text>
            </Pressable>

            {composeResult?.status === "ok" && composeResult.sentence ? (
              <View style={styles.successBox}>
                <Text style={styles.captionText}>
                  CÂU ĐỀ XUẤT (XÁC NHẬN TRƯỚC KHI ĐỌC)
                </Text>
                <Text style={styles.suggestedSentence}>
                  {composeResult.sentence}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: sentenceConfirmed }}
                  onPress={() => {
                    setSentenceConfirmed(true);
                    setSpeechNotice(
                      "Đã xác nhận câu. Phụ đề hiển thị tương phản cao; nhấn Phát âm nếu thiết bị hỗ trợ TTS.",
                    );
                  }}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryBtnText}>
                    {sentenceConfirmed
                      ? "Đã xác nhận câu"
                      : "Xác nhận câu trước khi đọc"}
                  </Text>
                </Pressable>
                {speechNotice ? (
                  <Text style={styles.successText}>{speechNotice}</Text>
                ) : null}
              </View>
            ) : null}

            {composeResult?.status === "fallback" ? (
              <View style={styles.warningBox}>
                <Text style={styles.warningText}>
                  Đang dùng chế độ dự phòng ({composeResult.fallbackReason}).
                  Dải token gốc ({composeResult.tokens.join(" · ")}) vẫn được
                  giữ nguyên để bạn sửa thủ công.
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      ) : (
        /* Văn bản -> Video Mode */
        <View style={styles.sectionGap}>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Chuyển văn bản sang video</Text>
            <TextInput
              accessibilityLabel="Nhập câu tiếng Việt hoặc gloss để phát video"
              value={textInput}
              onChangeText={setTextInput}
              placeholder="Ví dụ: uống nước minh..."
              placeholderTextColor={COLORS.inkMuted}
              style={styles.input}
            />
            <View style={styles.actionRow}>
              <Pressable
                accessibilityRole="button"
                onPress={handleGenerateTextToSign}
                style={styles.outlineBtn}
              >
                <Text style={styles.outlineBtnText}>Tạo chuỗi video</Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={renderingLong}
                onPress={() => void handleRenderLongVideo()}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>
                  {renderingLong ? "Đang ghép…" : "Tạo 1 video dài"}
                </Text>
              </Pressable>
            </View>

            {renderNotice ? (
              <View style={styles.warningBox}>
                <Text style={styles.warningText}>{renderNotice}</Text>
              </View>
            ) : null}

            {renderedVideo ? (
              <View style={styles.sectionGap}>
                <VideoPlayerBox
                  gloss={renderedVideo.gloss_tokens.join(" → ")}
                  meaningVi={`Video dài ${Math.round(renderedVideo.duration_ms / 100) / 10}s`}
                  videoUri={resolveMobilePlaybackUrl(
                    { url: renderedVideo.video_url, object_key: renderedVideo.video_url },
                    apiBaseUrl,
                  )}
                  offlineLabel="Video ghép FFmpeg"
                />
                <Text style={styles.captionText}>
                  Mốc từ: {renderedVideo.segments.map((s) => `${s.gloss}(${Math.round(s.start_ms / 100) / 10}s)`).join(" · ")}
                </Text>
              </View>
            ) : null}
          </View>

          {sequence.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>
                Kết quả phân tích ({sequence.length} mục)
              </Text>
              <View style={styles.chipWrap}>
                {sequence.map((item) =>
                  item.missing || !item.matchedSign ? (
                    <View key={item.id} style={styles.missingChip}>
                      <Text style={styles.warningText}>
                        {item.rawToken} (Chưa có video)
                      </Text>
                    </View>
                  ) : (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      onPress={() => {
                        const idx = matchedItems.findIndex(
                          (m) => m.id === item.id,
                        );
                        if (idx >= 0) setActiveMatchIdx(idx);
                      }}
                      style={[
                        styles.tokenChip,
                        currentMatch?.id === item.id && styles.tokenChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          currentMatch?.id === item.id &&
                            styles.chipTextActive,
                        ]}
                      >
                        {item.matchedSign.gloss.toUpperCase()}
                      </Text>
                    </Pressable>
                  ),
                )}
              </View>

              {currentMatch?.matchedSign ? (
                <View style={styles.sectionGap}>
                  <VideoPlayerBox
                    gloss={currentMatch.matchedSign.gloss}
                    meaningVi={currentMatch.matchedSign.meaning_vi}
                    videoUri={
                      currentLocalVideo ??
                      resolveMobilePlaybackUrl(currentRemoteVideo, apiBaseUrl)
                    }
                    offlineLabel="Catalog Studio"
                  />
                  <View style={styles.actionRow}>
                    <Pressable
                      accessibilityRole="button"
                      disabled={activeMatchIdx <= 0}
                      onPress={() =>
                        setActiveMatchIdx((p) => Math.max(0, p - 1))
                      }
                      style={[
                        styles.outlineBtn,
                        activeMatchIdx <= 0 && styles.btnDisabled,
                      ]}
                    >
                      <Text style={styles.outlineBtnText}>Ký hiệu trước</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      disabled={activeMatchIdx >= matchedItems.length - 1}
                      onPress={() =>
                        setActiveMatchIdx((p) =>
                          Math.min(matchedItems.length - 1, p + 1),
                        )
                      }
                      style={[
                        styles.outlineBtn,
                        activeMatchIdx >= matchedItems.length - 1 &&
                          styles.btnDisabled,
                      ]}
                    >
                      <Text style={styles.outlineBtnText}>Ký hiệu tiếp</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Text style={styles.warningText}>
                  Chưa có từ nào trong câu khớp với catalog video hiện có.
                </Text>
              )}
            </View>
          ) : null}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: COLORS.canvas },
  content: { padding: SPACING.base, gap: SPACING.base, paddingBottom: SPACING.xl },
  kicker: { ...TYPOGRAPHY.label, color: COLORS.primary },
  pageTitle: { ...TYPOGRAPHY.pageTitle, color: COLORS.ink },
  sectionTitle: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink, fontSize: 18, lineHeight: 24 },
  bodyText: { ...TYPOGRAPHY.body, color: COLORS.ink },
  mutedText: { ...TYPOGRAPHY.label, color: COLORS.inkMuted },
  captionText: { ...TYPOGRAPHY.caption, color: COLORS.inkMuted },
  modeRow: {
    flexDirection: "row",
    gap: SPACING.sm,
    backgroundColor: COLORS.surface,
    padding: SPACING.xs,
    borderRadius: RADII.panel,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  modeBtn: {
    flex: 1,
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    justifyContent: "center",
    alignItems: "center",
  },
  modeBtnActive: { backgroundColor: COLORS.primary },
  modeText: { ...TYPOGRAPHY.label, color: COLORS.inkMuted },
  modeTextActive: { color: COLORS.primaryForeground },
  sectionGap: { gap: SPACING.md },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.panel,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.base,
    gap: SPACING.md,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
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
  },
  cameraFallbackText: { ...TYPOGRAPHY.label, color: COLORS.surface },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  provisionalRow: { flexDirection: "row" },
  provisionalBadge: {
    ...TYPOGRAPHY.label,
    color: COLORS.warning,
    backgroundColor: COLORS.warningBg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.input,
  },
  tokenRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: COLORS.canvas,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.sm,
    gap: SPACING.sm,
  },
  tokenLabel: { ...TYPOGRAPHY.body, fontWeight: "600", color: COLORS.ink },
  editRow: { flexDirection: "row", alignItems: "center", gap: SPACING.sm, flex: 1 },
  inlineInput: {
    flex: 1,
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.canvas,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.body,
    color: COLORS.ink,
  },
  input: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.canvas,
    paddingHorizontal: SPACING.md,
    ...TYPOGRAPHY.body,
    color: COLORS.ink,
  },
  switchWrap: { flexDirection: "row", alignItems: "center", gap: SPACING.sm },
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
    paddingHorizontal: SPACING.md,
    justifyContent: "center",
    alignItems: "center",
  },
  outlineBtnText: { ...TYPOGRAPHY.label, color: COLORS.ink },
  dangerOutlineBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    minWidth: TOUCH_TARGET.minWidth,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.error,
    backgroundColor: COLORS.errorBg,
    paddingHorizontal: SPACING.md,
    justifyContent: "center",
    alignItems: "center",
  },
  dangerText: { ...TYPOGRAPHY.label, color: COLORS.error },
  btnDisabled: { opacity: 0.5 },
  warningBox: {
    backgroundColor: COLORS.warningBg,
    borderRadius: RADII.input,
    padding: SPACING.md,
  },
  warningText: { ...TYPOGRAPHY.label, color: COLORS.warning },
  successBox: {
    backgroundColor: COLORS.successBg,
    borderRadius: RADII.input,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  suggestedSentence: { ...TYPOGRAPHY.sectionTitle, color: COLORS.ink },
  successText: { ...TYPOGRAPHY.label, color: COLORS.success },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  missingChip: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    backgroundColor: COLORS.warningBg,
    paddingHorizontal: SPACING.md,
    justifyContent: "center",
  },
  tokenChip: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.canvas,
    paddingHorizontal: SPACING.md,
    justifyContent: "center",
  },
  tokenChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  chipText: { ...TYPOGRAPHY.label, color: COLORS.ink },
  chipTextActive: { color: COLORS.primaryForeground },
});
