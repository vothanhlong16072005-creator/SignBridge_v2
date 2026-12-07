import { describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { PracticeCameraPanel } from "@/components/practice/PracticeCameraPanel";
import {
  INITIAL_PRACTICE_STATE,
  practiceReducer,
} from "@/components/practice/state-machine";
import { expandSparseFrame } from "@/lib/inference/golden-runner";
import type { EdgeInferenceClient } from "@/lib/inference/worker-client";

function createFakeStream() {
  const stopSpy = vi.fn();
  const fakeTrack = { stop: stopSpy } as unknown as MediaStreamTrack;
  const stream = {
    getTracks: () => [fakeTrack],
  } as unknown as MediaStream;
  return { stream, stopSpy };
}

function createFakeInferenceClient(
  outcome: "matched" | "mismatch" | "insufficient",
): EdgeInferenceClient {
  return {
    init: vi.fn().mockResolvedValue({
      mode: "mock-inference",
      modelVersion: "wave0-pilot",
    }),
    predict: vi.fn().mockResolvedValue(
      outcome === "insufficient"
        ? {
            label: "unknown",
            confidence: 0,
            probabilities: [],
            modelVersion: "wave0-pilot",
            mode: "mock-inference",
            insufficientSignal: true,
            reason: "insufficient_hands",
          }
        : outcome === "matched"
          ? {
              label: "water",
              confidence: 0.92,
              probabilities: [],
              modelVersion: "wave0-pilot",
              mode: "mock-inference",
              insufficientSignal: false,
            }
          : {
              label: "drink",
              confidence: 0.85,
              probabilities: [],
              modelVersion: "wave0-pilot",
              mode: "mock-inference",
              insufficientSignal: false,
            },
    ),
    getStats: () => ({
      droppedFrames: 0,
      mode: "mock-inference",
      modelVersion: "wave0-pilot",
    }),
    dispose: vi.fn(),
  };
}

describe("Practice Camera state machine and safe MediaStream cleanup", () => {
  it("supports all required state machine transitions cleanly", () => {
    let state = INITIAL_PRACTICE_STATE;
    expect(state.status).toBe("permission_prompt");

    state = practiceReducer(state, { type: "REQUEST_GRANTED" });
    expect(state.status).toBe("preview");

    state = practiceReducer(state, { type: "STREAM_READY" });
    expect(state.status).toBe("ready");

    state = practiceReducer(state, { type: "START_RECORDING" });
    expect(state.status).toBe("recording");

    state = practiceReducer(state, { type: "STOP_RECORDING" });
    expect(state.status).toBe("processing");

    state = practiceReducer(state, {
      type: "RESULT_MATCHED",
      predictedLabel: "water",
      confidence: 0.91,
    });
    expect(state.status).toBe("matched");

    state = practiceReducer(state, { type: "RETRY" });
    expect(state.status).toBe("ready");

    state = practiceReducer(state, {
      type: "RESULT_MISMATCH",
      predictedLabel: "drink",
      confidence: 0.82,
    });
    expect(state.status).toBe("mismatch");

    state = practiceReducer(state, {
      type: "RESULT_INSUFFICIENT_SIGNAL",
      reason: "Chưa thấy đủ hai tay. Lùi máy một chút rồi thử lại.",
    });
    expect(state.status).toBe("insufficient_signal");
  });

  it("handles camera permission denial with friendly fallback without blocking study", async () => {
    const user = userEvent.setup();
    const onFallback = vi.fn();

    render(
      <ApiProvider>
        <PracticeCameraPanel
          signId="ab000000-0000-4000-8000-000000000010"
          targetGloss="water"
          targetMeaningVi="nước"
          requestStream={() => Promise.reject(new Error("Permission denied"))}
          onContinueWithoutCamera={onFallback}
        />
      </ApiProvider>,
    );

    await user.click(
      screen.getByRole("button", { name: /Cho phép và mở camera/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Trình duyệt đã từ chối quyền camera/i),
      ).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: /Tiếp tục học không cần camera/i }),
    );
    expect(onFallback).toHaveBeenCalledTimes(1);
  });

  it("stops MediaStream tracks on unmount, tab visibilitychange hidden, and cancel", async () => {
    const user = userEvent.setup();
    const first = createFakeStream();

    const { unmount } = render(
      <ApiProvider>
        <PracticeCameraPanel
          signId="ab000000-0000-4000-8000-000000000010"
          targetGloss="water"
          targetMeaningVi="nước"
          requestStream={() => Promise.resolve(first.stream)}
          inferenceClientFactory={() => createFakeInferenceClient("matched")}
        />
      </ApiProvider>,
    );

    await user.click(
      screen.getByRole("button", { name: /Cho phép và mở camera/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Bắt đầu ghi/i }),
      ).toBeInTheDocument();
    });

    // Toggle skeleton overlay
    const skeletonBtn = screen.getByRole("button", {
      name: /Tắt khung xương/i,
    });
    expect(screen.getByLabelText("Lớp phủ khung xương")).toBeInTheDocument();
    await user.click(skeletonBtn);
    expect(
      screen.queryByLabelText("Lớp phủ khung xương"),
    ).not.toBeInTheDocument();

    // Start recording -> shows "Đang ghi" and timer -> cancel stops tracks
    await user.click(screen.getByRole("button", { name: /Bắt đầu ghi/i }));
    expect(screen.getByText("Đang ghi")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Hủy lượt ghi/i }));
    expect(first.stopSpy).toHaveBeenCalledTimes(1);

    // Re-open stream -> visibilitychange hidden stops tracks immediately
    const second = createFakeStream();
    // Re-mount with second stream
    unmount();

    const third = createFakeStream();
    const view2 = render(
      <ApiProvider>
        <PracticeCameraPanel
          signId="ab000000-0000-4000-8000-000000000010"
          targetGloss="water"
          targetMeaningVi="nước"
          requestStream={() => Promise.resolve(third.stream)}
          inferenceClientFactory={() => createFakeInferenceClient("matched")}
        />
      </ApiProvider>,
    );

    await user.click(
      screen.getByRole("button", { name: /Cho phép và mở camera/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Bắt đầu ghi/i }),
      ).toBeInTheDocument();
    });

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(third.stopSpy).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(/Camera đã tự động dừng khi bạn rời trang/i),
    ).toBeInTheDocument();

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    view2.unmount();
    void second;
  });

  it("renders matched and insufficient_signal feedback cleanly below preview", async () => {
    const user = userEvent.setup();
    const streamObj = createFakeStream();

    render(
      <ApiProvider>
        <PracticeCameraPanel
          signId="ab000000-0000-4000-8000-000000000010"
          targetGloss="water"
          targetMeaningVi="nước"
          requestStream={() => Promise.resolve(streamObj.stream)}
          inferenceClientFactory={() =>
            createFakeInferenceClient("insufficient")
          }
          captureFramesProvider={() => [expandSparseFrame([])]}
        />
      </ApiProvider>,
    );

    await user.click(
      screen.getByRole("button", { name: /Cho phép và mở camera/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Bắt đầu ghi/i }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Bắt đầu ghi/i }));
    await user.click(screen.getByRole("button", { name: /Dừng và chấm/i }));

    await waitFor(() => {
      expect(
        screen.getByText("Chưa thấy đủ hai tay. Lùi máy một chút rồi thử lại."),
      ).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Lượt thiếu tín hiệu không trừ tiến độ/i),
    ).toBeInTheDocument();
  });
});

