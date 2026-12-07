export type PracticeState =
  | {
      status: "permission_prompt";
      deniedReason: string | null;
      interruptedNotice: string | null;
    }
  | { status: "preview" }
  | { status: "ready" }
  | { status: "recording"; elapsedMs: number }
  | { status: "processing" }
  | {
      status: "matched";
      predictedLabel: string;
      confidence: number;
    }
  | {
      status: "mismatch";
      predictedLabel: string;
      confidence: number;
    }
  | {
      status: "insufficient_signal";
      reason: string;
    };

export type PracticeEvent =
  | { type: "REQUEST_GRANTED" }
  | { type: "REQUEST_DENIED"; reason: string }
  | { type: "STREAM_READY" }
  | { type: "START_RECORDING" }
  | { type: "TICK_RECORDING"; elapsedMs: number }
  | { type: "STOP_RECORDING" }
  | { type: "CANCEL_RECORDING" }
  | { type: "RESULT_MATCHED"; predictedLabel: string; confidence: number }
  | { type: "RESULT_MISMATCH"; predictedLabel: string; confidence: number }
  | { type: "RESULT_INSUFFICIENT_SIGNAL"; reason: string }
  | { type: "RETRY" }
  | { type: "TAB_HIDDEN" };

export const INITIAL_PRACTICE_STATE: PracticeState = {
  status: "permission_prompt",
  deniedReason: null,
  interruptedNotice: null,
};

export function practiceReducer(
  state: PracticeState,
  event: PracticeEvent,
): PracticeState {
  switch (event.type) {
    case "REQUEST_GRANTED":
      return { status: "preview" };
    case "REQUEST_DENIED":
      return {
        status: "permission_prompt",
        deniedReason: event.reason,
        interruptedNotice: null,
      };
    case "STREAM_READY":
      if (state.status === "preview") {
        return { status: "ready" };
      }
      return state;
    case "START_RECORDING":
      if (state.status === "ready" || state.status === "preview") {
        return { status: "recording", elapsedMs: 0 };
      }
      return state;
    case "TICK_RECORDING":
      if (state.status === "recording") {
        return { status: "recording", elapsedMs: event.elapsedMs };
      }
      return state;
    case "STOP_RECORDING":
      if (state.status === "recording") {
        return { status: "processing" };
      }
      return state;
    case "CANCEL_RECORDING":
      return {
        status: "permission_prompt",
        deniedReason: null,
        interruptedNotice: "Đã hủy lượt ghi và tắt camera an toàn.",
      };
    case "TAB_HIDDEN":
      if (state.status === "permission_prompt") {
        return state;
      }
      return {
        status: "permission_prompt",
        deniedReason: null,
        interruptedNotice:
          "Camera đã tự động dừng khi bạn rời trang hoặc chuyển tab.",
      };
    case "RESULT_MATCHED":
      return {
        status: "matched",
        predictedLabel: event.predictedLabel,
        confidence: event.confidence,
      };
    case "RESULT_MISMATCH":
      return {
        status: "mismatch",
        predictedLabel: event.predictedLabel,
        confidence: event.confidence,
      };
    case "RESULT_INSUFFICIENT_SIGNAL":
      return {
        status: "insufficient_signal",
        reason: event.reason,
      };
    case "RETRY":
      return { status: "ready" };
    default:
      return state;
  }
}

export function stopMediaStreamTracks(stream: MediaStream | null): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Ignore already-stopped track errors
    }
  }
}

export function formatRecordingTimer(elapsedMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const secs = String(totalSeconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

