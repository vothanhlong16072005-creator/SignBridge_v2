import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { SubtitleEvent, SubtitleSource } from "@signbridge/shared-domain";
import { ApiError } from "@signbridge/api-sdk";
import { useMobile } from "@/app/MobileContext";
import {
  bindCameraAppStateCleanup,
  createOfflineVisionController,
} from "@/inference/offline-vision";
import {
  createAndJoinLiveRoom,
  createInitialCallControlState,
  EMPTY_MOBILE_SUBTITLE_BUFFER,
  endLiveRoomCall,
  ingestMobileSubtitleEvent,
  joinExistingLiveRoom,
  MOBILE_SUBTITLE_SOURCE_LABELS,
  MobileSignalingFilter,
  toggleMobileMicMute,
  type MobileCallControlState,
  type MobileRoomIceServers,
  type MobileRoomJoinResult,
  type MobileRoomSummary,
  type MobileSubtitleBuffer,
} from "@/room/live-room-service";
import { COLORS, RADII, SPACING, TOUCH_TARGET, TYPOGRAPHY } from "@/styles/tokens";
import { SignBridgeVisionView } from "../../modules/signbridge-vision/src";

export interface LiveRoomScreenProps {
  onExit: () => void;
  initialDataChannelState?: "open" | "lost";
}

export function LiveRoomScreen({
  onExit,
  initialDataChannelState = "open",
}: LiveRoomScreenProps) {
  const { client, isOnline } = useMobile();
  const vision = useMemo(() => createOfflineVisionController(), []);

  const [roomIdInput, setRoomIdInput] = useState("");
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [roomSummary, setRoomSummary] = useState<MobileRoomSummary | null>(null);
  const [joinInfo, setJoinInfo] = useState<MobileRoomJoinResult | null>(null);
  const [iceServers, setIceServers] = useState<MobileRoomIceServers | null>(null);
  const [controls, setControls] = useState<MobileCallControlState>(() =>
    createInitialCallControlState(initialDataChannelState),
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [subtitles, setSubtitles] = useState<MobileSubtitleBuffer>(
    EMPTY_MOBILE_SUBTITLE_BUFFER,
  );
  const [draftText, setDraftText] = useState("");
  const [draftSource, setDraftSource] =
    useState<SubtitleSource>("manual_correction");
  const seqRef = useRef(0);
  const socketRef = useRef<WebSocket | null>(null);
  const filterRef = useRef(new MobileSignalingFilter());
  const streamIdRef = useRef("00000000-0000-4000-8000-000000000011");

  const cleanupMediaAndSocket = useCallback(() => {
    void vision.stopSession();
    if (socketRef.current) {
      try {
        socketRef.current.close();
      } catch {
        // ignore close errors
      }
      socketRef.current = null;
    }
  }, [vision]);

  useEffect(() => {
    const unbind = bindCameraAppStateCleanup(AppState, () => {
      cleanupMediaAndSocket();
      setControls((prev) => ({ ...prev, cameraEnabled: false }));
    });
    return () => {
      unbind();
      cleanupMediaAndSocket();
    };
  }, [cleanupMediaAndSocket]);

  const connectSignaling = useCallback(
    (joined: MobileRoomJoinResult) => {
      try {
        const wsUrl = `${joined.signaling_url}${joined.signaling_url.includes("?") ? "&" : "?"}ticket=${encodeURIComponent(joined.signaling_ticket)}`;
        if (typeof WebSocket === "undefined") return;
        const ws = new WebSocket(wsUrl);
        socketRef.current = ws;
        ws.addEventListener("message", (ev) => {
          let payload: unknown;
          try {
            payload = JSON.parse(String(ev.data));
          } catch {
            return;
          }
          const accepted = filterRef.current.accept(payload, joined.room_id);
          if (accepted?.kind === "leave") {
            cleanupMediaAndSocket();
            setControls((prev) => ({ ...prev, ended: true }));
          }
        });
      } catch {
        // ignore socket failures in restricted environments
      }
    },
    [cleanupMediaAndSocket],
  );

  const handleCreateRoom = async () => {
    if (!isOnline || busy) {
      setErrorMsg("Cần kết nối mạng để tạo phòng 1-1.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const { room, joined, ice } = await createAndJoinLiveRoom(client);
      setRoomSummary(room);
      setRoomIdInput(room.room_id);
      setInviteCodeInput(room.invite_code);
      setJoinInfo(joined);
      setIceServers(ice);
      setControls(createInitialCallControlState(initialDataChannelState));
      setSubtitles(EMPTY_MOBILE_SUBTITLE_BUFFER);
      seqRef.current = 0;
      await vision.startSession();
      connectSignaling(joined);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Không thể tạo phòng 1-1 lúc này.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async () => {
    if (!isOnline || busy) {
      setErrorMsg("Cần kết nối mạng để tham gia phòng.");
      return;
    }
    if (!roomIdInput.trim()) {
      setErrorMsg("Vui lòng nhập ID phòng.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      const { joined, ice } = await joinExistingLiveRoom(
        client,
        roomIdInput.trim(),
        inviteCodeInput,
      );
      setJoinInfo(joined);
      setIceServers(ice);
      setControls(createInitialCallControlState(initialDataChannelState));
      setSubtitles(EMPTY_MOBILE_SUBTITLE_BUFFER);
      seqRef.current = 0;
      await vision.startSession();
      connectSignaling(joined);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Không thể vào phòng 1-1.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSendSubtitle = () => {
    if (
      !joinInfo ||
      controls.dataChannelState !== "open" ||
      controls.ended ||
      !draftText.trim()
    ) {
      return;
    }
    seqRef.current += 1;
    const senderId =
      joinInfo.participants.find((p) => p.role === joinInfo.role)?.user_id ??
      "00000000-0000-4000-8000-000000000012";
    const event: SubtitleEvent = {
      type: "subtitle",
      room_id: joinInfo.room_id,
      stream_id: streamIdRef.current,
      sender_id: senderId,
      sequence_id: seqRef.current,
      source: draftSource,
      text: draftText.trim(),
      is_final: true,
      created_at: new Date().toISOString(),
    };
    setSubtitles((prev) => ingestMobileSubtitleEvent(prev, event).next);
    setDraftText("");
  };

  const handleEndCall = async () => {
    setBusy(true);
    try {
      if (joinInfo && !controls.ended) {
        const next = await endLiveRoomCall(client, joinInfo.room_id, controls);
        setControls(next);
      }
    } catch {
      setControls((prev) => ({ ...prev, ended: true }));
    } finally {
      cleanupMediaAndSocket();
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.headerRow}>
        <Text style={styles.pageTitle}>Phòng 1-1</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            cleanupMediaAndSocket();
            onExit();
          }}
          style={styles.outlineBtn}
        >
          <Text style={styles.outlineBtnText}>Quay lại Studio</Text>
        </Pressable>
      </View>

      {errorMsg ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : null}

      {!joinInfo ? (
        <View style={styles.sectionGap}>
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Tạo phòng mới</Text>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleCreateRoom()}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>
                {busy ? "Đang tạo phòng…" : "Tạo phòng 1-1"}
              </Text>
            </Pressable>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Tham gia bằng mã mời</Text>
            <TextInput
              value={roomIdInput}
              onChangeText={setRoomIdInput}
              placeholder="ID phòng (UUID)"
              placeholderTextColor={COLORS.inkMuted}
              style={styles.input}
            />
            <TextInput
              value={inviteCodeInput}
              onChangeText={setInviteCodeInput}
              placeholder="Mã mời"
              placeholderTextColor={COLORS.inkMuted}
              style={styles.input}
            />
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleJoinRoom()}
              style={styles.outlineBtn}
            >
              <Text style={styles.outlineBtnText}>Vào phòng</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.sectionGap}>
          <View style={styles.card}>
            <Text style={styles.captionText}>
              Vai trò: {joinInfo.role === "host" ? "Chủ phòng" : "Khách"} · ICE:{" "}
              {iceServers?.ice_servers.length ?? 0} máy chủ
            </Text>
            {roomSummary ? (
              <Text style={styles.captionText}>
                Mã mời: {roomSummary.invite_code}
              </Text>
            ) : null}

            <View style={styles.cameraStage}>
              {controls.cameraEnabled && SignBridgeVisionView ? (
                <SignBridgeVisionView
                  style={styles.cameraView}
                  active={controls.cameraEnabled && !controls.ended}
                  facing="front"
                />
              ) : (
                <Text style={styles.cameraFallbackText}>
                  {controls.ended
                    ? "Cuộc gọi đã kết thúc"
                    : "Camera Live Room tạm tắt"}
                </Text>
              )}
            </View>

            {controls.dataChannelState === "lost" ? (
              <View style={styles.warningBox}>
                <Text style={styles.warningText}>
                  Mất kênh phụ đề DataChannel. Nút tắt micro và kết thúc phòng
                  vẫn hoạt động bình thường.
                </Text>
              </View>
            ) : null}

            <View style={styles.actionRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: controls.micMuted }}
                onPress={() => setControls((prev) => toggleMobileMicMute(prev))}
                style={styles.outlineBtn}
              >
                <Text style={styles.outlineBtnText}>
                  {controls.micMuted ? "Đang tắt micro" : "Tắt micro"}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  setControls((prev) => ({
                    ...prev,
                    cameraEnabled: !prev.cameraEnabled,
                  }))
                }
                style={styles.outlineBtn}
              >
                <Text style={styles.outlineBtnText}>
                  {controls.cameraEnabled ? "Tắt camera" : "Bật camera"}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  setControls((prev) => ({
                    ...prev,
                    dataChannelState:
                      prev.dataChannelState === "open" ? "lost" : "open",
                  }))
                }
                style={styles.outlineBtn}
              >
                <Text style={styles.outlineBtnText}>
                  {controls.dataChannelState === "open"
                    ? "Ngắt kênh phụ đề"
                    : "Thử nối lại kênh"}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void handleEndCall()}
                style={styles.dangerBtn}
              >
                <Text style={styles.dangerBtnText}>Kết thúc phòng</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Phụ đề thời gian thực</Text>
            {subtitles.items.length === 0 ? (
              <Text style={styles.captionText}>
                Chưa có phụ đề nào. Hỗ trợ nguồn STT, Ký hiệu và Bản sửa.
              </Text>
            ) : (
              subtitles.items.map((item) => (
                <View
                  key={`${item.stream_id}:${item.sequence_id}`}
                  style={styles.subtitleRow}
                >
                  <Text style={styles.subtitleBadge}>
                    {MOBILE_SUBTITLE_SOURCE_LABELS[item.source]} #{item.sequence_id}
                  </Text>
                  <Text style={styles.bodyText}>{item.text}</Text>
                </View>
              ))
            )}

            <View style={styles.sourceRow}>
              {(["manual_correction", "sign_recognition", "stt"] as const).map(
                (src) => (
                  <Pressable
                    key={src}
                    accessibilityRole="button"
                    onPress={() => setDraftSource(src)}
                    style={[
                      styles.sourceBtn,
                      draftSource === src && styles.sourceBtnActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.sourceBtnText,
                        draftSource === src && styles.sourceBtnTextActive,
                      ]}
                    >
                      {MOBILE_SUBTITLE_SOURCE_LABELS[src]}
                    </Text>
                  </Pressable>
                ),
              )}
            </View>

            <TextInput
              value={draftText}
              onChangeText={setDraftText}
              editable={controls.dataChannelState === "open" && !controls.ended}
              placeholder="Nhập phụ đề hoặc bản sửa..."
              placeholderTextColor={COLORS.inkMuted}
              style={styles.input}
            />
            <Pressable
              accessibilityRole="button"
              disabled={controls.dataChannelState !== "open" || controls.ended}
              onPress={handleSendSubtitle}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>Gửi phụ đề</Text>
            </Pressable>
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: COLORS.canvas },
  content: { padding: SPACING.base, gap: SPACING.base },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  pageTitle: { ...TYPOGRAPHY.pageTitle, color: COLORS.ink },
  sectionTitle: { ...TYPOGRAPHY.sectionTitle, fontSize: 18, lineHeight: 24, color: COLORS.ink },
  bodyText: { ...TYPOGRAPHY.body, color: COLORS.ink },
  captionText: { ...TYPOGRAPHY.caption, color: COLORS.inkMuted },
  sectionGap: { gap: SPACING.base },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.panel,
    padding: SPACING.base,
    gap: SPACING.sm,
  },
  cameraStage: {
    height: 200,
    borderRadius: RADII.video,
    backgroundColor: COLORS.cameraSurround,
    justifyContent: "center",
    alignItems: "center",
    overflow: "hidden",
  },
  cameraView: { width: "100%", height: "100%" },
  cameraFallbackText: { ...TYPOGRAPHY.body, color: COLORS.primaryForeground },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.sm },
  sourceRow: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.xs },
  sourceBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    justifyContent: "center",
  },
  sourceBtnActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  sourceBtnText: { ...TYPOGRAPHY.caption, color: COLORS.ink },
  sourceBtnTextActive: { color: COLORS.primaryForeground },
  subtitleRow: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.input,
    padding: SPACING.sm,
    backgroundColor: COLORS.canvas,
    gap: 4,
  },
  subtitleBadge: { ...TYPOGRAPHY.caption, color: COLORS.primary, fontWeight: "700" },
  input: {
    minHeight: TOUCH_TARGET.minHeight,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    borderRadius: RADII.input,
    paddingHorizontal: SPACING.md,
    backgroundColor: COLORS.canvas,
    color: COLORS.ink,
    fontSize: 15,
  },
  primaryBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    paddingHorizontal: SPACING.base,
    borderRadius: RADII.input,
    backgroundColor: COLORS.primary,
    justifyContent: "center",
    alignItems: "center",
  },
  primaryBtnText: { ...TYPOGRAPHY.label, color: COLORS.primaryForeground },
  outlineBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.borderStrong,
    backgroundColor: COLORS.surface,
    justifyContent: "center",
    alignItems: "center",
  },
  outlineBtnText: { ...TYPOGRAPHY.label, color: COLORS.ink },
  dangerBtn: {
    minHeight: TOUCH_TARGET.minHeight,
    paddingHorizontal: SPACING.base,
    borderRadius: RADII.input,
    backgroundColor: COLORS.error,
    justifyContent: "center",
    alignItems: "center",
  },
  dangerBtnText: { ...TYPOGRAPHY.label, color: COLORS.primaryForeground },
  warningBox: {
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.warning,
    backgroundColor: COLORS.warningBg,
    padding: SPACING.sm,
  },
  warningText: { ...TYPOGRAPHY.caption, color: COLORS.warning },
  errorBox: {
    borderRadius: RADII.input,
    borderWidth: 1,
    borderColor: COLORS.error,
    backgroundColor: COLORS.errorBg,
    padding: SPACING.sm,
  },
  errorText: { ...TYPOGRAPHY.caption, color: COLORS.error },
});

