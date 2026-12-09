import { describe, expect, it, vi } from "vitest";
import { contracts, createClient } from "@signbridge/api-sdk";
import { createMockHandlers, MOCK_BASE_URL } from "@signbridge/api-sdk/mock";
import { setupServer } from "msw/node";
import {
  computeCer,
  decodeCtcGreedyIndices,
  editDistance,
  runFingerspelling,
} from "../src/inference/fingerspelling-service";
import {
  createAndJoinLiveRoom,
  createInitialCallControlState,
  EMPTY_MOBILE_SUBTITLE_BUFFER,
  endLiveRoomCall,
  ingestMobileSubtitleEvent,
  MobileSignalingFilter,
  toggleMobileMicMute,
} from "../src/room/live-room-service";
import { TOUCH_TARGET } from "../src/styles/tokens";

describe("Wave 4 Mobile: Fingerspelling CTC & Live Room signaling/subtitle controls", () => {
  it("decodes CTC double letters cleanly and computes CER", () => {
    expect(decodeCtcGreedyIndices([0, 1, 1, 0, 14, 14, 0, 14, 14, 0, 1, 0])).toBe("ANNA");
    expect(decodeCtcGreedyIndices([10, 0, 1, 26, 0, 26])).toBe("JAZZ");
    expect(editDistance("JAZZ", "JAZ")).toBe(1);

    const cer = computeCer([
      { reference: "Anna", hypothesis: "ANNA" },
      { reference: "JAZZ", hypothesis: "" },
    ]);
    expect(cer.totalChars).toBe(8);
    expect(cer.totalEdits).toBe(4);
    expect(cer.cer).toBe(0.5);
  });

  it("blocks offline fingerspelling, enforces consent, and resolves ANNA via API SDK", async () => {
    const server = setupServer(...createMockHandlers(MOCK_BASE_URL));
    server.listen({ onUnhandledRequest: "error" });
    try {
      const client = createClient({ baseUrl: MOCK_BASE_URL, token: () => "mobile-w4-user" });
      const frame = Array.from({ length: 543 }, (): [number, number, number] => [0.1, 0.2, 0]);
      const landmarks = [frame, frame];

      const off = await runFingerspelling({ client, isOnline: false, landmarks });
      expect(off.status).toBe("offline");

      const noConsent = await runFingerspelling({ client, isOnline: true, landmarks });
      expect(noConsent.status).toBe("needs_consent");

      await client.setConsent("reverse_landmarks", {
        scope_key: "account",
        terms_version: "v1",
        granted: true,
      });

      const ok = await runFingerspelling({ client, isOnline: true, landmarks });
      expect(ok.status).toBe("matched");
      if (ok.status === "matched") {
        expect(ok.text).toBe("ANNA");
      }
    } finally {
      server.close();
    }
  });

  it("orders subtitles monotonically by sequence_id, filters stale signaling, and preserves mic mute + endRoom when DataChannel drops", async () => {
    const server = setupServer(...createMockHandlers(MOCK_BASE_URL));
    server.listen({ onUnhandledRequest: "error" });
    try {
      const host = createClient({ baseUrl: MOCK_BASE_URL, token: () => "mobile-host" });
      const { room, joined, ice } = await createAndJoinLiveRoom(host);
      expect(joined.role).toBe("host");
      expect(ice.ttl_seconds).toBe(300);

      const streamId = "11111111-1111-4111-8111-111111111111";
      const senderId = "22222222-2222-4222-8222-222222222222";
      let buf = EMPTY_MOBILE_SUBTITLE_BUFFER;
      buf = ingestMobileSubtitleEvent(buf, {
        type: "subtitle",
        room_id: room.room_id,
        stream_id: streamId,
        sender_id: senderId,
        sequence_id: 2,
        source: "sign_recognition",
        text: "WATER",
        is_final: true,
        created_at: "2026-12-09T10:00:02.000Z",
      }).next;
      buf = ingestMobileSubtitleEvent(buf, {
        type: "subtitle",
        room_id: room.room_id,
        stream_id: streamId,
        sender_id: senderId,
        sequence_id: 1,
        source: "stt",
        text: "Xin chào",
        is_final: true,
        created_at: "2026-12-09T10:00:01.000Z",
      }).next;
      expect(buf.items.map((i) => i.sequence_id)).toEqual([1, 2]);

      const filter = new MobileSignalingFilter();
      const evtId = "33333333-3333-4333-8333-333333333333";
      expect(
        filter.accept(
          { room_id: room.room_id, event_id: evtId, kind: "offer", negotiation_id: "neg-new" },
          room.room_id,
        ),
      ).not.toBeNull();
      expect(
        filter.accept(
          { room_id: room.room_id, event_id: evtId, kind: "offer", negotiation_id: "neg-new" },
          room.room_id,
        ),
      ).toBeNull();
      expect(
        filter.accept(
          {
            room_id: room.room_id,
            event_id: "44444444-4444-4444-8444-444444444444",
            kind: "ice_candidate",
            negotiation_id: "neg-old",
          },
          room.room_id,
        ),
      ).toBeNull();

      // Simulate DataChannel lost: mic mute toggle & endRoom still function
      let ctrl = createInitialCallControlState("lost");
      ctrl = toggleMobileMicMute(ctrl);
      expect(ctrl.micMuted).toBe(true);
      const endSpy = vi.spyOn(host, "endRoom");
      ctrl = await endLiveRoomCall(host, room.room_id, ctrl);
      expect(ctrl.ended).toBe(true);
      expect(endSpy).toHaveBeenCalledWith(room.room_id);
      expect(TOUCH_TARGET.minHeight).toBeGreaterThanOrEqual(48);
      expect(contracts.SPELLING_MODEL_VERSION).toBe("asl-fs-en-v1");
    } finally {
      server.close();
    }
  });
});

