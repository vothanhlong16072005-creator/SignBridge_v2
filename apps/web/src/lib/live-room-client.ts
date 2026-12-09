import {
  signalingEventSchema,
  subtitleEventSchema,
  type SignalingEvent,
  type SubtitleEvent,
  type SubtitleSource,
} from "@signbridge/shared-domain";

export const SUBTITLE_SOURCE_LABELS: Record<SubtitleSource, string> = {
  stt: "STT",
  sign_recognition: "Ký hiệu",
  manual_correction: "Bản sửa",
};

export interface SubtitleBufferState {
  /** Keyed by `${stream_id}:${sequence_id}` to ignore out-of-order duplicates cleanly. */
  byKey: ReadonlyMap<string, SubtitleEvent>;
  items: readonly SubtitleEvent[];
}

export const EMPTY_SUBTITLE_BUFFER: SubtitleBufferState = {
  byKey: new Map(),
  items: [],
};

export function ingestSubtitleEvent(
  state: SubtitleBufferState,
  raw: unknown,
): { next: SubtitleBufferState; accepted: SubtitleEvent | null } {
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

export class SignalingEventFilter {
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

export function buildWebSocketSignalingUrl(
  signalingUrl: string,
  ticket: string,
): string {
  const url = new URL(signalingUrl);
  url.searchParams.set("ticket", ticket);
  return url.toString();
}

