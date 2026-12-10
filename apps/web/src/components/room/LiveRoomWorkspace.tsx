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
  Check,
  Copy,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Send,
  Video,
  VideoOff,
  WifiOff,
} from "lucide-react";
import type { z } from "zod";
import { ApiError, contracts } from "@signbridge/api-sdk";
import type { SignalingEvent, SubtitleEvent, SubtitleSource } from "@signbridge/shared-domain";
import { useApi } from "@/components/providers/ApiProvider";
import { usePreferences } from "@/components/providers/PreferencesProvider";
import { PageBanner } from "@/components/ui/PageBanner";
import { LiveCallIcon } from "@/components/ui/SignBridgeIcons";
import { stopMediaStreamTracks } from "@/components/practice/state-machine";
import {
  buildWebSocketSignalingUrl,
  EMPTY_SUBTITLE_BUFFER,
  ingestSubtitleEvent,
  SignalingEventFilter,
  SUBTITLE_SOURCE_LABELS,
  type SubtitleBufferState,
} from "@/lib/live-room-client";

type RoomSummary = z.infer<typeof contracts.roomSummary>;
type RoomJoinResult = z.infer<typeof contracts.roomJoinResult>;
type RoomIceServers = z.infer<typeof contracts.roomIceServers>;

export interface LiveRoomWorkspaceProps {
  requestStream?: () => Promise<MediaStream>;
  createSocket?: (url: string) => WebSocket;
  initialDataChannelState?: "open" | "lost";
}

export function LiveRoomWorkspace({
  requestStream,
  createSocket,
  initialDataChannelState = "open",
}: LiveRoomWorkspaceProps = {}) {
  const { client } = useApi();
  const { t } = usePreferences();

  const [roomIdInput, setRoomIdInput] = useState("");
  const [inviteCodeInput, setInviteCodeInput] = useState("");
  const [activeRoom, setActiveRoom] = useState<RoomSummary | null>(null);
  const [joinInfo, setJoinInfo] = useState<RoomJoinResult | null>(null);
  const [iceConfig, setIceConfig] = useState<RoomIceServers | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [callEnded, setCallEnded] = useState(false);

  const [micMuted, setMicMuted] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [dataChannelState, setDataChannelState] = useState<"open" | "lost">(
    initialDataChannelState,
  );
  const [wsConnected, setWsConnected] = useState(false);

  const [subtitles, setSubtitles] = useState<SubtitleBufferState>(
    EMPTY_SUBTITLE_BUFFER,
  );
  const [draftSubtitle, setDraftSubtitle] = useState("");
  const [draftSource, setDraftSource] =
    useState<SubtitleSource>("manual_correction");
  const seqRef = useRef(0);
  const streamIdRef = useRef<string>(
    typeof globalThis.crypto !== "undefined" && globalThis.crypto.randomUUID
      ? globalThis.crypto.randomUUID()
      : "00000000-0000-4000-8000-000000000001",
  );

  const mountedRef = useRef(true);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const socketRef = useRef<WebSocket | null>(null);
  const filterRef = useRef(new SignalingEventFilter());

  const releaseResources = useCallback(() => {
    stopMediaStreamTracks(mediaStreamRef.current);
    mediaStreamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    if (socketRef.current) {
      try {
        socketRef.current.close();
      } catch {
        // ignore close errors
      }
      socketRef.current = null;
    }
    setWsConnected(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      releaseResources();
    };
  }, [releaseResources]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && mediaStreamRef.current) {
        stopMediaStreamTracks(mediaStreamRef.current);
        mediaStreamRef.current = null;
        setCameraEnabled(false);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  useEffect(() => {
    if (videoRef.current && mediaStreamRef.current) {
      videoRef.current.srcObject = mediaStreamRef.current;
    }
  }, [joinInfo, cameraEnabled]);

  const attachMediaAndSocket = useCallback(
    async (joined: RoomJoinResult) => {
      const acquire =
        requestStream ??
        (async () => {
          if (
            typeof navigator === "undefined" ||
            !navigator.mediaDevices?.getUserMedia
          ) {
            return null as unknown as MediaStream;
          }
          return navigator.mediaDevices.getUserMedia({
            video: true,
            audio: true,
          });
        });

      try {
        const stream = await acquire();
        if (!mountedRef.current) {
          stopMediaStreamTracks(stream);
          return;
        }
        if (stream) {
          mediaStreamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        }
      } catch {
        if (mountedRef.current) {
          setErrorMsg(
            "Không thể mở camera/micro trình duyệt. Bạn vẫn có thể theo dõi phụ đề và điều khiển cuộc gọi.",
          );
        }
      }

      try {
        const wsUrl = buildWebSocketSignalingUrl(
          joined.signaling_url,
          joined.signaling_ticket,
        );
        const ws = createSocket
          ? createSocket(wsUrl)
          : typeof WebSocket !== "undefined"
            ? new WebSocket(wsUrl)
            : null;
        if (!ws) return;
        socketRef.current = ws;
        ws.addEventListener("open", () => {
          if (mountedRef.current) setWsConnected(true);
        });
        ws.addEventListener("close", () => {
          if (mountedRef.current) setWsConnected(false);
        });
        ws.addEventListener("message", (event) => {
          if (!mountedRef.current) return;
          let decoded: unknown;
          try {
            decoded = JSON.parse(String(event.data));
          } catch {
            return;
          }
          const accepted = filterRef.current.accept(decoded, joined.room_id);
          if (!accepted) return;
          if (accepted.kind === "leave") {
            setCallEnded(true);
            releaseResources();
          }
        });
      } catch {
        if (mountedRef.current) {
          setWsConnected(false);
        }
      }
    },
    [createSocket, releaseResources, requestStream],
  );

  const handleCreateRoom = async () => {
    setBusy(true);
    setErrorMsg(null);
    setCallEnded(false);
    try {
      const created = await client.createRoom();
      const joined = await client.joinRoom(created.room_id, {
        invite_code: created.invite_code,
      });
      const ice = await client.roomIceServers(created.room_id);
      if (!mountedRef.current) return;
      setActiveRoom(created);
      setRoomIdInput(created.room_id);
      setInviteCodeInput(created.invite_code);
      setJoinInfo(joined);
      setIceConfig(ice);
      setSubtitles(EMPTY_SUBTITLE_BUFFER);
      seqRef.current = 0;
      await attachMediaAndSocket(joined);
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Không thể tạo phòng 1-1. Vui lòng thử lại.",
      );
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleJoinRoom = async (e: FormEvent) => {
    e.preventDefault();
    const targetId = roomIdInput.trim();
    if (!targetId) {
      setErrorMsg("Vui lòng nhập ID phòng.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setCallEnded(false);
    try {
      const joined = await client.joinRoom(targetId, {
        invite_code: inviteCodeInput.trim() || undefined,
      });
      const ice = await client.roomIceServers(targetId);
      if (!mountedRef.current) return;
      setJoinInfo(joined);
      setIceConfig(ice);
      setSubtitles(EMPTY_SUBTITLE_BUFFER);
      seqRef.current = 0;
      await attachMediaAndSocket(joined);
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof ApiError && err.status === 403) {
        setErrorMsg("Mã mời không đúng hoặc bạn chưa được mời vào phòng này.");
      } else if (err instanceof ApiError && err.status === 409) {
        setErrorMsg("Phòng đã đủ 2 người tham gia.");
      } else if (err instanceof ApiError && err.status === 410) {
        setErrorMsg("Phòng đã kết thúc hoặc hết hạn.");
      } else {
        setErrorMsg("Không thể tham gia phòng lúc này.");
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleToggleMic = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    for (const track of mediaStreamRef.current?.getAudioTracks?.() ?? []) {
      track.enabled = !nextMuted;
    }
  };

  const handleToggleCamera = () => {
    const nextEnabled = !cameraEnabled;
    setCameraEnabled(nextEnabled);
    for (const track of mediaStreamRef.current?.getVideoTracks?.() ?? []) {
      track.enabled = nextEnabled;
    }
  };

  const pushSubtitleEvent = useCallback(
    (rawEvent: SubtitleEvent) => {
      setSubtitles((prev) => ingestSubtitleEvent(prev, rawEvent).next);
    },
    [],
  );

  const handleSendSubtitle = (e: FormEvent) => {
    e.preventDefault();
    if (!joinInfo || dataChannelState !== "open" || !draftSubtitle.trim()) {
      return;
    }
    seqRef.current += 1;
    const senderId =
      joinInfo.participants.find((p) => p.role === joinInfo.role)?.user_id ??
      joinInfo.participants[0]?.user_id ??
      "00000000-0000-4000-8000-000000000002";

    const evt: SubtitleEvent = {
      type: "subtitle",
      room_id: joinInfo.room_id,
      stream_id: streamIdRef.current,
      sender_id: senderId,
      sequence_id: seqRef.current,
      source: draftSource,
      text: draftSubtitle.trim(),
      is_final: true,
      created_at: new Date().toISOString(),
    };
    pushSubtitleEvent(evt);
    setDraftSubtitle("");
  };

  const handleEndRoom = async () => {
    const targetRoomId = joinInfo?.room_id ?? activeRoom?.room_id;
    setBusy(true);
    try {
      if (targetRoomId && !callEnded) {
        if (
          socketRef.current &&
          socketRef.current.readyState === WebSocket.OPEN
        ) {
          const leaveEvent: SignalingEvent = {
            room_id: targetRoomId,
            event_id: globalThis.crypto.randomUUID(),
            kind: "leave",
          };
          socketRef.current.send(JSON.stringify(leaveEvent));
        }
        await client.endRoom(targetRoomId);
      }
    } catch {
      // Allow clean local exit even if remote already closed.
    } finally {
      releaseResources();
      if (mountedRef.current) {
        setCallEnded(true);
        setBusy(false);
      }
    }
  };

  const handleCopyInvite = async () => {
    if (!activeRoom) return;
    const text = `Phòng: ${activeRoom.room_id}\nMã mời: ${activeRoom.invite_code}`;
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedInvite(true);
      setTimeout(() => {
        if (mountedRef.current) setCopiedInvite(false);
      }, 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const roomStatusLabel = useMemo(() => {
    if (callEnded) return "Cuộc gọi đã kết thúc";
    if (!joinInfo) return "Chưa vào phòng";
    if (wsConnected) return "Đang kết nối signaling 1-1";
    return "Đã vào phòng (chờ peer / signaling)";
  }, [callEnded, joinInfo, wsConnected]);

  return (
    <div className="space-y-6">
      <PageBanner
        kicker={t.banners.room.kicker}
        title={t.banners.room.title}
        subtitle={t.banners.room.subtitle}
        icon={<LiveCallIcon className="h-4 w-4" />}
      />

      {errorMsg ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-panel border border-danger/30 bg-danger-bg px-4 py-3 text-sm text-danger"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      ) : null}

      {!joinInfo ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section
            aria-label="Tạo phòng 1-1 mới"
            className="space-y-4 rounded-panel border border-border bg-surface p-5 shadow-sm lg:col-span-5"
          >
            <h2 className="text-lg font-semibold text-ink">Tạo phòng mới</h2>
            <p className="text-sm text-ink-muted">
              Tạo phòng riêng tư tối đa 2 người (hiệu lực 30 phút) và nhận mã
              mời một chạm.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCreateRoom()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-input bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-60"
            >
              <Video className="h-4 w-4" aria-hidden="true" />
              <span>Tạo phòng 1-1</span>
            </button>
          </section>

          <section
            aria-label="Tham gia phòng bằng mã mời"
            className="space-y-4 rounded-panel border border-border bg-surface p-5 shadow-sm lg:col-span-7"
          >
            <h2 className="text-lg font-semibold text-ink">
              Tham gia phòng bằng mã mời
            </h2>
            <form onSubmit={(e) => void handleJoinRoom(e)} className="space-y-3">
              <div>
                <label
                  htmlFor="room-id-input"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                >
                  ID Phòng (UUID)
                </label>
                <input
                  id="room-id-input"
                  type="text"
                  value={roomIdInput}
                  onChange={(e) => setRoomIdInput(e.target.value)}
                  placeholder="Ví dụ: 550e8400-e29b-41d4-a716-446655440000"
                  className="min-h-[44px] w-full rounded-input border border-border bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label
                  htmlFor="invite-code-input"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-ink-muted"
                >
                  Mã mời
                </label>
                <input
                  id="invite-code-input"
                  type="text"
                  value={inviteCodeInput}
                  onChange={(e) => setInviteCodeInput(e.target.value)}
                  placeholder="Nhập mã mời từ người tạo phòng"
                  className="min-h-[44px] w-full rounded-input border border-border bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-input border border-primary bg-surface px-5 py-2.5 text-sm font-semibold text-primary hover:bg-primary/5 disabled:opacity-60"
              >
                <span>Vào phòng</span>
              </button>
            </form>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section
            aria-label="Khung gọi video và điều khiển"
            className="space-y-4 lg:col-span-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-panel border border-border bg-surface px-4 py-3 text-sm">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-primary" aria-hidden="true" />
                <span className="font-semibold text-ink">{roomStatusLabel}</span>
                <span className="rounded-input bg-canvas px-2 py-0.5 text-xs text-ink-muted">
                  Vai trò: {joinInfo.role === "host" ? "Chủ phòng" : "Khách"} ·{" "}
                  {joinInfo.participants.length}/2 người
                </span>
              </div>
              {activeRoom ? (
                <button
                  type="button"
                  onClick={() => void handleCopyInvite()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-input border border-border px-3 py-1 text-xs font-semibold text-ink hover:bg-canvas"
                >
                  {copiedInvite ? (
                    <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Mã mời: {activeRoom.invite_code}</span>
                </button>
              ) : null}
            </div>

            {dataChannelState === "lost" ? (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-panel border border-warning/40 bg-warning-bg px-4 py-3 text-sm text-warning"
              >
                <div className="flex items-center gap-2">
                  <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Mất kênh phụ đề DataChannel. Nút tắt micro và rời/kết thúc
                    phòng vẫn hoạt động bình thường.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDataChannelState("open")}
                  className="min-h-[36px] rounded-input border border-warning px-2.5 py-1 text-xs font-semibold text-warning"
                >
                  Thử nối lại kênh
                </button>
              </div>
            ) : null}

            <div className="overflow-hidden rounded-video border-2 border-camera-surround bg-camera-surround text-surface">
              <div className="relative aspect-video w-full bg-camera-surround">
                <video
                  ref={videoRef}
                  autoPlay
                  muted
                  playsInline
                  aria-label="Video cá nhân trong phòng 1-1"
                  className="h-full w-full -scale-x-100 object-cover"
                />
                <div className="absolute bottom-3 left-3 rounded-input bg-camera-surround/90 px-3 py-1 text-xs font-medium text-surface">
                  ICE servers: {iceConfig?.ice_servers.length ?? 0} cấu hình (TTL{" "}
                  {iceConfig?.ttl_seconds ?? 300}s)
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-surface/15 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={micMuted}
                    onClick={handleToggleMic}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-input border border-surface/30 px-4 py-2 text-sm font-semibold text-surface hover:bg-surface/10"
                  >
                    {micMuted ? (
                      <MicOff className="h-4 w-4 text-warning" aria-hidden="true" />
                    ) : (
                      <Mic className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{micMuted ? "Đang tắt micro" : "Tắt micro"}</span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={!cameraEnabled}
                    onClick={handleToggleCamera}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-input border border-surface/30 px-4 py-2 text-sm font-semibold text-surface hover:bg-surface/10"
                  >
                    {cameraEnabled ? (
                      <Video className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <VideoOff className="h-4 w-4 text-warning" aria-hidden="true" />
                    )}
                    <span>{cameraEnabled ? "Tắt camera" : "Bật camera"}</span>
                  </button>

                  {dataChannelState === "open" ? (
                    <button
                      type="button"
                      onClick={() => setDataChannelState("lost")}
                      className="inline-flex min-h-[48px] items-center gap-1.5 rounded-input border border-surface/25 px-3 py-2 text-xs font-medium text-surface/85 hover:bg-surface/10"
                    >
                      <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Ngắt kênh phụ đề</span>
                    </button>
                  ) : null}
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleEndRoom()}
                  className="inline-flex min-h-[48px] items-center gap-2 rounded-input bg-danger px-4 py-2 text-sm font-semibold text-surface hover:opacity-90 disabled:opacity-60"
                >
                  <PhoneOff className="h-4 w-4" aria-hidden="true" />
                  <span>{callEnded ? "Rời phòng" : "Kết thúc phòng"}</span>
                </button>
              </div>
            </div>
          </section>

          <section
            aria-label="Phụ đề thời gian thực"
            className="flex flex-col justify-between space-y-4 rounded-panel border border-border bg-surface p-5 shadow-sm lg:col-span-5"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-ink">
                  Phụ đề cuộc gọi
                </h2>
                <span className="text-xs text-ink-muted">
                  Thứ tự monotonic (`sequence_id`)
                </span>
              </div>

              <div
                aria-live="polite"
                className="max-h-72 space-y-2 overflow-y-auto rounded-input border border-border bg-canvas p-3"
              >
                {subtitles.items.length === 0 ? (
                  <p className="text-sm text-ink-muted">
                    Chưa có phụ đề nào. Gửi bản sửa thủ công hoặc phát hiện từ
                    luồng STT/Ký hiệu.
                  </p>
                ) : (
                  subtitles.items.map((item) => (
                    <div
                      key={`${item.stream_id}:${item.sequence_id}`}
                      className="rounded-input border border-border bg-surface px-3 py-2 text-sm"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                        <span className="rounded bg-primary/10 px-2 py-0.5 font-semibold text-primary">
                          {SUBTITLE_SOURCE_LABELS[item.source]}
                        </span>
                        <span className="text-ink-muted">
                          #{item.sequence_id}
                        </span>
                      </div>
                      <p className="text-ink">{item.text}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            <form
              onSubmit={handleSendSubtitle}
              className="space-y-3 border-t border-border pt-3"
            >
              <div className="flex items-center gap-2">
                <label
                  htmlFor="subtitle-source-select"
                  className="text-xs font-semibold text-ink-muted"
                >
                  Nguồn:
                </label>
                <select
                  id="subtitle-source-select"
                  value={draftSource}
                  onChange={(e) =>
                    setDraftSource(e.target.value as SubtitleSource)
                  }
                  disabled={dataChannelState !== "open" || callEnded}
                  className="min-h-[40px] rounded-input border border-border bg-canvas px-2.5 text-xs font-semibold text-ink"
                >
                  <option value="manual_correction">Bản sửa</option>
                  <option value="sign_recognition">Ký hiệu</option>
                  <option value="stt">STT</option>
                </select>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="Nội dung phụ đề hoặc bản sửa"
                  value={draftSubtitle}
                  onChange={(e) => setDraftSubtitle(e.target.value)}
                  disabled={dataChannelState !== "open" || callEnded}
                  placeholder="Nhập phụ đề hoặc bản sửa..."
                  className="min-h-[44px] flex-1 rounded-input border border-border bg-canvas px-3 py-2 text-sm text-ink disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={
                    dataChannelState !== "open" ||
                    callEnded ||
                    !draftSubtitle.trim()
                  }
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-input bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Gửi</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}

