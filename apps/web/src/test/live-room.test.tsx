import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MOCK_BASE_URL } from "@signbridge/api-sdk/mock";
import { AppShell } from "@/components/layout/AppShell";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { LiveRoomWorkspace } from "@/components/room/LiveRoomWorkspace";
import { createWebApiClient } from "@/lib/api/client";
import {
  EMPTY_SUBTITLE_BUFFER,
  ingestSubtitleEvent,
  SignalingEventFilter,
} from "@/lib/live-room-client";

vi.mock("next/navigation", () => ({
  usePathname: () => "/room",
}));

function createFakeRoomMedia() {
  const audioStop = vi.fn();
  const videoStop = vi.fn();
  const audioTrack = { enabled: true, stop: audioStop } as unknown as MediaStreamTrack;
  const videoTrack = { enabled: true, stop: videoStop } as unknown as MediaStreamTrack;
  const stream = {
    getTracks: () => [audioTrack, videoTrack],
    getAudioTracks: () => [audioTrack],
    getVideoTracks: () => [videoTrack],
  } as unknown as MediaStream;
  return { stream, audioTrack, videoTrack, audioStop, videoStop };
}

class FakeWebSocket {
  readyState = 1;
  close = vi.fn(() => {
    this.readyState = 3;
    for (const cb of this.listeners.get("close") ?? []) cb(new Event("close"));
  });
  send = vi.fn();
  private listeners = new Map<string, ((ev: unknown) => void)[]>();
  addEventListener(type: string, cb: (ev: unknown) => void) {
    const list = this.listeners.get(type) ?? [];
    list.push(cb);
    this.listeners.set(type, list);
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Wave 4: Live Room UI (/room), subtitle monotonic ordering, degraded DataChannel, and cleanup", () => {
  it("renders Phòng 1-1 link in AppShell and enforces monotonic sequence_id + signaling filters", () => {
    render(
      <AppShell>
        <div>Room</div>
      </AppShell>,
    );
    const links = screen.getAllByRole("link", { name: /Phòng 1-1/i });
    expect(links.length).toBeGreaterThan(0);

    const roomId = "11111111-1111-4111-8111-111111111111";
    const streamId = "22222222-2222-4222-8222-222222222222";
    const senderId = "33333333-3333-4333-8333-333333333333";

    let buf = EMPTY_SUBTITLE_BUFFER;
    buf = ingestSubtitleEvent(buf, {
      type: "subtitle",
      room_id: roomId,
      stream_id: streamId,
      sender_id: senderId,
      sequence_id: 2,
      source: "sign_recognition",
      text: "WATER",
      is_final: true,
      created_at: "2026-12-09T10:00:02.000Z",
    }).next;
    buf = ingestSubtitleEvent(buf, {
      type: "subtitle",
      room_id: roomId,
      stream_id: streamId,
      sender_id: senderId,
      sequence_id: 1,
      source: "stt",
      text: "Xin chào",
      is_final: true,
      created_at: "2026-12-09T10:00:01.000Z",
    }).next;
    // Duplicate sequence_id ignored
    buf = ingestSubtitleEvent(buf, {
      type: "subtitle",
      room_id: roomId,
      stream_id: streamId,
      sender_id: senderId,
      sequence_id: 1,
      source: "stt",
      text: "Duplicate",
      is_final: true,
      created_at: "2026-12-09T10:00:01.000Z",
    }).next;

    expect(buf.items.map((item) => item.sequence_id)).toEqual([1, 2]);
    expect(buf.items.map((item) => item.text)).toEqual(["Xin chào", "WATER"]);

    const filter = new SignalingEventFilter();
    const offerId = "44444444-4444-4444-8444-444444444444";
    expect(
      filter.accept(
        { room_id: roomId, event_id: offerId, kind: "offer", negotiation_id: "neg-2" },
        roomId,
      ),
    ).not.toBeNull();
    // Duplicate event_id rejected
    expect(
      filter.accept(
        { room_id: roomId, event_id: offerId, kind: "offer", negotiation_id: "neg-2" },
        roomId,
      ),
    ).toBeNull();
    // Stale negotiation_id rejected
    expect(
      filter.accept(
        {
          room_id: roomId,
          event_id: "55555555-5555-4555-8555-555555555555",
          kind: "answer",
          negotiation_id: "neg-1",
        },
        roomId,
      ),
    ).toBeNull();
  });

  it("creates a room, keeps mic mute & endRoom working when DataChannel drops, and releases tracks/sockets on unmount", async () => {
    const user = userEvent.setup();
    const client = createWebApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => "room-host-1",
      sleep: async () => {},
    });
    const endRoomSpy = vi.spyOn(client, "endRoom");
    const media = createFakeRoomMedia();
    const ws = new FakeWebSocket();

    const { unmount } = render(
      <ApiProvider clientOverride={client}>
        <LiveRoomWorkspace
          requestStream={async () => media.stream}
          createSocket={() => ws as unknown as WebSocket}
        />
      </ApiProvider>,
    );

    await user.click(screen.getByRole("button", { name: /Tạo phòng 1-1/i }));
    await waitFor(() => {
      expect(screen.getByText(/Mã mời:/i)).toBeInTheDocument();
    });

    // Send a manual correction subtitle
    await user.type(
      screen.getByLabelText(/Nội dung phụ đề hoặc bản sửa/i),
      "Tôi tên là Mai",
    );
    await user.click(screen.getByRole("button", { name: /^Gửi$/i }));
    expect(await screen.findByText("Tôi tên là Mai")).toBeInTheDocument();
    expect(screen.getByText("#1")).toBeInTheDocument();

    // Drop DataChannel and verify mic mute + endRoom remain active and functional
    await user.click(screen.getByRole("button", { name: /Ngắt kênh phụ đề/i }));
    expect(await screen.findByText(/Mất kênh phụ đề DataChannel/i)).toBeInTheDocument();

    const muteBtn = screen.getByRole("button", { name: /Tắt micro/i });
    await user.click(muteBtn);
    expect(media.audioTrack.enabled).toBe(false);

    await user.click(screen.getByRole("button", { name: /Kết thúc phòng/i }));
    await waitFor(() => {
      expect(endRoomSpy).toHaveBeenCalledTimes(1);
    });
    expect(media.audioStop).toHaveBeenCalled();
    expect(media.videoStop).toHaveBeenCalled();
    expect(ws.close).toHaveBeenCalled();

    unmount();
  });
});

