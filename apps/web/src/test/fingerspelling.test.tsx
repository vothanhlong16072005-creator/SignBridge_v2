import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MOCK_BASE_URL } from "@signbridge/api-sdk/mock";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { StudioWorkspace } from "@/components/studio/StudioWorkspace";
import { createWebApiClient } from "@/lib/api/client";
import { computeCer, decodeCtcGreedyIndices, editDistance } from "@/lib/fingerspelling";

vi.mock("next/navigation", () => ({
  usePathname: () => "/studio",
}));

function createFakeStream() {
  const stopSpy = vi.fn();
  const fakeTrack = { stop: stopSpy } as unknown as MediaStreamTrack;
  const stream = {
    getTracks: () => [fakeTrack],
    getAudioTracks: () => [],
    getVideoTracks: () => [fakeTrack],
  } as unknown as MediaStream;
  return { stream, stopSpy };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Wave 4: Web Fingerspelling CTC helpers and Studio FS: token insertion", () => {
  it("decodes CTC sequences preserving double letters separated by blanks and computes CER", () => {
    // A, A, blank, N, N, blank, N, N, blank, A -> ANNA
    expect(decodeCtcGreedyIndices([0, 1, 1, 0, 14, 14, 0, 14, 14, 0, 1, 0])).toBe("ANNA");
    expect(decodeCtcGreedyIndices([1, 14, 14, 1])).toBe("ANA");
    expect(editDistance("JAZZ", "JAZ")).toBe(1);

    const metrics = computeCer([
      { reference: "Mai", hypothesis: "MAI" },
      { reference: "JAZZ", hypothesis: "" },
    ]);
    expect(metrics.totalChars).toBe(7);
    expect(metrics.totalEdits).toBe(4);
    expect(metrics.cer).toBeCloseTo(4 / 7, 5);
  });

  it("handles missing consent notice and appends FS:ANNA token into Studio when granted", async () => {
    const user = userEvent.setup();
    const client = createWebApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => "demo-learner-fs",
      sleep: async () => {},
    });
    const { stream, stopSpy } = createFakeStream();

    const { unmount } = render(
      <ApiProvider clientOverride={client}>
        <StudioWorkspace requestStream={async () => stream} />
      </ApiProvider>,
    );

    await user.click(screen.getByRole("button", { name: /Mở camera Studio/i }));
    const fsBtn = await screen.findByRole("button", { name: /Đánh vần \(FS:\)/i });
    await user.click(fsBtn);

    expect(
      await screen.findByText(/Cần bật quyền gửi tọa độ landmark/i),
    ).toBeInTheDocument();

    await client.setConsent("reverse_landmarks", {
      scope_key: "account",
      terms_version: "v1",
      granted: true,
    });

    await user.click(fsBtn);
    await waitFor(() => {
      expect(screen.getByText("FS:ANNA")).toBeInTheDocument();
    });

    unmount();
    expect(stopSpy).toHaveBeenCalled();
  });
});

