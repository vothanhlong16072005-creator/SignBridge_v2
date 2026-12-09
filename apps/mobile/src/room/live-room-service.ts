import type { z } from "zod";
import { contracts } from "@signbridge/api-sdk";
import {
  signalingEventSchema,
  subtitleEventSchema,
  type SignalingEvent,
  type SubtitleEvent,
  type SubtitleSource,
} from "@signbridge/shared-domain";
import type { SignBridgeMobileClient } from "@/lib/api/client";

export type MobileRoomSummary = z.infer<typeof contracts.roomSummary>;
export type MobileRoomJoinResult = z.infer<typeof contracts.roomJoinResult>;
export type MobileRoomIceServers = z.infer<typeof contracts.roomIceServers>;

export const MOBILE_SUBTITLE_SOURCE_LABELS: Record<SubtitleSource, string> = {
  stt: "STT",
  sign_recognition: "Ký hiệu",
  manual_correction: "Bản sửa",
};

export interface MobileSubtitleBuffer {
  byKey: ReadonlyMap<string, SubtitleEvent>;
  items: readonly SubtitleEvent[];
}

export const EMPTY_MOBILE_SUBTITLE_BUFFER: MobileSubtitleBuffer = {
  byKey: new Map(),
  items: [],
};

export function ingestMobileSubtitleEvent(
  state: MobileSubtitleBuffer,
  raw: unknown,
): { next: MobileSubtitleBuffer; accepted: SubtitleEvent | null } {
  const parsed = subtitleEventSchema.safeParse(raw);
  if (!parsed.success) {
    return { next: state, accepted: null };
  }
  const event = parsed.data;
  const key = `${event.stream_id}:${event.sequence_id}`;
  if (state.byKey.has(key)) {
    return { next: state, accepted: null };
  }
  const nextMap = new Map(state.byKey);
  nextMap.set(key, event);
  const nextItems = [...state.items, event].sort((a, b) => {
    if (a.stream_id === b.stream_id) {
      return a.sequence_id - b.sequence_id;
    }
    const timeDiff = Date.parse(a.created_at) - Date.parse(b.created_at);
    return timeDiff !== 0 ? timeDiff : a.sequence_id - b.sequence_id;
  });
  return {
    next: { byKey: nextMap, items: nextItems },
    accepted: event,
  };
}

export class MobileSignalingFilter {
  private readonly seenEventIds = new Set<string>();
  private latestNegotiationId: string | null = null;

  accept(raw: unknown, expectedRoomId: string): SignalingEvent | null {
    const parsed = signalingEventSchema.safeParse(raw);
    if (!parsed.success || parsed.data.room_id !== expectedRoomId) {
      return null;
    }
    const event = parsed.data;
    if (this.seenEventIds.has(event.event_id)) {
      return null;
    }
    this.seenEventIds.add(event.event_id);

    if (event.kind === "offer" || event.kind === "stream_reset") {
      if (event.negotiation_id) {
        this.latestNegotiationId = event.negotiation_id;
      }
    } else if (
      (event.kind === "answer" || event.kind === "ice_candidate") &&
      event.negotiation_id &&
      this.latestNegotiationId &&
      event.negotiation_id !== this.latestNegotiationId
    ) {
      return null;
    }

    return event;
  }
}

export interface MobileCallControlState {
  micMuted: boolean;
  cameraEnabled: boolean;
  dataChannelState: "open" | "lost";
  ended: boolean;
}

export function createInitialCallControlState(
  dataChannelState: "open" | "lost" = "open",
): MobileCallControlState {
  return {
    micMuted: false,
    cameraEnabled: true,
    dataChannelState,
    ended: false,
  };
}

export function toggleMobileMicMute(
  state: MobileCallControlState,
): MobileCallControlState {
  // Always allow mic mute toggle even if DataChannel is lost.
  return { ...state, micMuted: !state.micMuted };
}

export async function createAndJoinLiveRoom(
  client: Pick<SignBridgeMobileClient, "createRoom" | "joinRoom" | "roomIceServers">,
) {
  const room = await client.createRoom();
  const joined = await client.joinRoom(room.room_id, {
    invite_code: room.invite_code,
  });
  const ice = await client.roomIceServers(room.room_id);
  return { room, joined, ice };
}

export async function joinExistingLiveRoom(
  client: Pick<SignBridgeMobileClient, "joinRoom" | "roomIceServers">,
  roomId: string,
  inviteCode?: string,
) {
  const joined = await client.joinRoom(roomId, {
    invite_code: inviteCode?.trim() || undefined,
  });
  const ice = await client.roomIceServers(roomId);
  return { joined, ice };
}

export async function endLiveRoomCall(
  client: Pick<SignBridgeMobileClient, "endRoom">,
  roomId: string,
  state: MobileCallControlState,
): Promise<MobileCallControlState> {
  await client.endRoom(roomId);
  return { ...state, ended: true };
}

