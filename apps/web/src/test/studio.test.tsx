import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MOCK_BASE_URL } from "@signbridge/api-sdk/mock";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { AppShell } from "@/components/layout/AppShell";
import { StudioWorkspace } from "@/components/studio/StudioWorkspace";
import {
  clearAllTokens,
  editToken,
  INITIAL_TOKEN_STABILIZER_STATE,
  insertToken,
  observePauseOrNoHands,
  observePrediction,
  removeToken,
} from "@/components/studio/token-stabilizer";
import { matchTextToCatalog } from "@/components/studio/text-to-sign";
import { createWebApiClient } from "@/lib/api/client";
import { mockServer } from "@/test/setup";

vi.mock("next/navigation", () => ({
  usePathname: () => "/studio",
}));

function createFakeStream() {
  const stopSpy = vi.fn();
  const fakeTrack = { stop: stopSpy } as unknown as MediaStreamTrack;
  const stream = {
    getTracks: () => [fakeTrack],
  } as unknown as MediaStream;
  return { stream, stopSpy };
}

function makeTestClient() {
  return createWebApiClient({
    baseUrl: MOCK_BASE_URL,
    token: () => "demo-learner",
    sleep: async () => {},
  });
}

afterEach(() => {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => "visible",
  });
  vi.restoreAllMocks();
});

describe("Task B3.2: Web Studio workspace (/studio), token stabilizer, LLM fallback, and text-to-sign", () => {
  it("renders Studio navigation link (/studio) in AppShell", () => {
    render(
      <AppShell>
        <div>Studio content</div>
      </AppShell>,
    );

    const studioLinks = screen.getAllByRole("link", { name: "Studio" });
    expect(studioLinks.length).toBeGreaterThan(0);
    for (const link of studioLinks) {
      expect(link).toHaveAttribute("href", "/studio");
    }
  });

  it("handles token-stabilizer provisional -> pause commit -> release window repeat -> manual edit/delete", () => {
    const cfg = { pauseThresholdMs: 900, releaseWindowMs: 700, maxTokens: 64 };
    let state = INITIAL_TOKEN_STABILIZER_STATE;

    // 1. Provisional token observed
    state = observePrediction(
      state,
      { gloss: "water", confidence: 0.91, timestampMs: 1000 },
      cfg,
    );
    expect(state.provisional?.gloss).toBe("WATER");
    expect(state.committed).toHaveLength(0);

    // 2. Short pause (<900ms) keeps provisional
    state = observePauseOrNoHands(state, 1500, cfg);
    expect(state.provisional?.gloss).toBe("WATER");
    expect(state.committed).toHaveLength(0);

    // 3. Pause >= 900ms commits WATER
    state = observePauseOrNoHands(state, 1950, cfg);
    expect(state.provisional).toBeNull();
    expect(state.committed.map((t) => t.gloss)).toEqual(["WATER"]);

    // 4. Immediate repeat before releaseWindowMs is suppressed
    state = observePrediction(
      state,
      { gloss: "water", confidence: 0.89, timestampMs: 2100 },
      cfg,
    );
    expect(state.provisional).toBeNull();

    // 5. After releaseWindowMs (>= 700ms with no hands), same word can repeat
    state = observePauseOrNoHands(state, 2200, cfg);
    state = observePauseOrNoHands(state, 3000, cfg);
    expect(state.releaseReadyForRepeat).toBe(true);

    state = observePrediction(
      state,
      { gloss: "water", confidence: 0.93, timestampMs: 3100 },
      cfg,
    );
    expect(state.provisional?.gloss).toBe("WATER");
    state = observePauseOrNoHands(state, 4100, cfg);
    expect(state.committed.map((t) => t.gloss)).toEqual(["WATER", "WATER"]);

    // 6. Manual insert, edit, remove, clear
    state = insertToken(state, "not", 1, cfg);
    expect(state.committed.map((t) => t.gloss)).toEqual([
      "WATER",
      "NOT",
      "WATER",
    ]);

    const secondId = state.committed[1]!.id;
    state = editToken(state, secondId, "drink");
    expect(state.committed.map((t) => t.gloss)).toEqual([
      "WATER",
      "DRINK",
      "WATER",
    ]);

    state = removeToken(state, secondId);
    expect(state.committed.map((t) => t.gloss)).toEqual(["WATER", "WATER"]);

    state = clearAllTokens(state);
    expect(state.committed).toHaveLength(0);
  });

  it("stops MediaStream on unmount, visibilitychange hidden, and switching to Văn bản → Video", async () => {
    const user = userEvent.setup();
    const first = createFakeStream();
    const second = createFakeStream();
    let count = 0;

    const { unmount } = render(
      <ApiProvider clientOverride={makeTestClient()}>
        <StudioWorkspace
          requestStream={() => {
            count += 1;
            return Promise.resolve(count === 1 ? first.stream : second.stream);
          }}
        />
      </ApiProvider>,
    );

    await user.click(screen.getByRole("button", { name: /Mở camera Studio/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Nhận 1 ký hiệu/i }),
      ).toBeInTheDocument();
    });

    // Switch to Văn bản -> Video stops camera immediately
    await user.click(screen.getByRole("tab", { name: "Văn bản → Video" }));
    expect(first.stopSpy).toHaveBeenCalledTimes(1);

    // Switch back, re-open camera, then hide tab
    await user.click(screen.getByRole("tab", { name: "Ký hiệu → Câu" }));
    await user.click(screen.getByRole("button", { name: /Mở camera Studio/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Nhận 1 ký hiệu/i }),
      ).toBeInTheDocument();
    });

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(second.stopSpy).toHaveBeenCalledTimes(1);

    unmount();
  });

  it("supports camera token capture, manual editing, compose with negation, and confirmation-gated TTS", async () => {
    const user = userEvent.setup();
    const streamObj = createFakeStream();
    const speakSpy = vi.fn();

    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: { speak: speakSpy },
    });
    globalThis.SpeechSynthesisUtterance = function FakeUtterance(
      this: { text: string; lang: string },
      text: string,
    ) {
      this.text = text;
      this.lang = "";
    } as unknown as typeof SpeechSynthesisUtterance;

    let capturedPayload: {
      tokens: string[];
      locale: string;
      preserve_negation?: boolean;
    } | null = null;

    mockServer.use(
      http.post(`${MOCK_BASE_URL}/studio/compose`, async ({ request }) => {
        capturedPayload = (await request.json()) as {
          tokens: string[];
          locale: string;
          preserve_negation?: boolean;
        };
        return HttpResponse.json({
          request_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
          status: "ok",
          sentence: "Minh không uống nước phải không?",
          tokens: capturedPayload.tokens,
          fallback_reason: null,
          model_version: "studio-llm-v1",
        });
      }),
    );

    render(
      <ApiProvider clientOverride={makeTestClient()}>
        <StudioWorkspace
          requestStream={() => Promise.resolve(streamObj.stream)}
          capturePredictionProvider={async () => ({
            gloss: "water",
            confidence: 0.94,
          })}
          pauseThresholdMs={900}
          releaseWindowMs={700}
        />
      </ApiProvider>,
    );

    await user.click(screen.getByRole("button", { name: /Mở camera Studio/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Nhận 1 ký hiệu/i }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Nhận 1 ký hiệu/i }));
    await waitFor(() => {
      expect(screen.getByText("WATER")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Chốt token tạm/i }));
    expect(screen.getByText("Dải token đã chốt (1/64)")).toBeInTheDocument();

    // Insert proper noun & negation tokens manually
    const manualInput = screen.getByLabelText("Chèn token thủ công");
    await user.type(manualInput, "MINH");
    await user.click(screen.getByRole("button", { name: "Chèn" }));

    await user.type(manualInput, "NOT");
    await user.click(screen.getByRole("button", { name: "Chèn" }));

    // Edit MINH -> MINH_ANH
    await user.click(screen.getByRole("button", { name: "Sửa token MINH" }));
    const editBox = screen.getByLabelText("Sửa token thứ 2");
    await user.clear(editBox);
    await user.type(editBox, "MINH_ANH");
    await user.click(screen.getByRole("button", { name: "Lưu" }));
    expect(screen.getByText("MINH_ANH")).toBeInTheDocument();

    // Compose sentence
    await user.click(screen.getByRole("button", { name: /Gợi ý câu/i }));
    await waitFor(() => {
      expect(screen.getByTestId("llm-suggested-sentence")).toHaveTextContent(
        "Minh không uống nước phải không?",
      );
    });
    expect(capturedPayload).toEqual({
      tokens: ["WATER", "MINH_ANH", "NOT"],
      locale: "vi",
      preserve_negation: true,
    });

    // TTS is blocked until explicit confirmation checkbox is checked
    const speakBtn = screen.getByRole("button", { name: /Đọc thành tiếng/i });
    expect(speakBtn).toBeDisabled();
    expect(speakSpy).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("checkbox", {
        name: /Xác nhận câu trước khi đọc thành tiếng/i,
      }),
    );
    expect(speakBtn).toBeEnabled();
    await user.click(speakBtn);
    expect(speakSpy).toHaveBeenCalledTimes(1);
  });

  it("preserves committed tokens when POST /studio/compose returns status: fallback or network error", async () => {
    const user = userEvent.setup();
    let mode: "fallback" | "network_error" = "fallback";

    mockServer.use(
      http.post(`${MOCK_BASE_URL}/studio/compose`, () => {
        if (mode === "network_error") {
          return HttpResponse.error();
        }
        return HttpResponse.json({
          request_id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
          status: "fallback",
          sentence: null,
          tokens: ["NOT", "DRINK"],
          fallback_reason: "LLM timeout",
          model_version: null,
        });
      }),
    );

    render(
      <ApiProvider clientOverride={makeTestClient()}>
        <StudioWorkspace />
      </ApiProvider>,
    );

    const manualInput = screen.getByLabelText("Chèn token thủ công");
    await user.type(manualInput, "NOT");
    await user.click(screen.getByRole("button", { name: "Chèn" }));
    await user.type(manualInput, "DRINK");
    await user.click(screen.getByRole("button", { name: "Chèn" }));

    await user.click(screen.getByRole("button", { name: /Gợi ý câu/i }));
    await waitFor(() => {
      expect(
        screen.getByText("Chế độ dự phòng (LLM fallback)"),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("NOT")).toBeInTheDocument();
    expect(screen.getByText("DRINK")).toBeInTheDocument();

    // Still editable on network error
    mode = "network_error";
    await user.click(screen.getByRole("button", { name: /Gợi ý câu/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/Không kết nối được dịch vụ gợi ý câu/i),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("NOT")).toBeInTheDocument();
    expect(screen.getByText("DRINK")).toBeInTheDocument();
  });

  it("matches catalog signs and flags missing words in Văn bản → Video mode", async () => {
    const user = userEvent.setup();

    const quickMatch = matchTextToCatalog("uong nuoc ten_rieng", [
      {
        id: "ab000000-0000-4000-8000-000000000006",
        gloss: "drink",
        meaning_vi: "uống",
        topic: "daily",
        poster_url: null,
        practice_available: true,
      },
      {
        id: "ab000000-0000-4000-8000-000000000010",
        gloss: "water",
        meaning_vi: "nước",
        topic: "food",
        poster_url: null,
        practice_available: true,
      },
    ]);
    expect(quickMatch.map((i) => ({ raw: i.rawToken, missing: i.missing }))).toEqual([
      { raw: "uong", missing: false },
      { raw: "nuoc", missing: false },
      { raw: "ten_rieng", missing: true },
    ]);

    render(
      <ApiProvider clientOverride={makeTestClient()}>
        <StudioWorkspace />
      </ApiProvider>,
    );

    await user.click(screen.getByRole("tab", { name: "Văn bản → Video" }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Tạo chuỗi video" }),
      ).toBeInTheDocument();
    });

    await user.type(
      screen.getByLabelText("Nhập câu tiếng Việt hoặc gloss tiếng Anh"),
      "uống nước minh",
    );
    const generateBtn = screen.getByRole("button", { name: "Tạo chuỗi video" });
    expect(generateBtn).toBeEnabled();
    await user.click(generateBtn);

    await waitFor(() => {
      expect(
        screen.getByText("minh — Chưa có video trong catalog"),
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Ký hiệu 1 / 2")).toBeInTheDocument();
    expect(screen.getByText("DRINK — uống")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Ký hiệu tiếp/i }));
    expect(screen.getByText("Ký hiệu 2 / 2")).toBeInTheDocument();
    expect(screen.getByText("WATER — nước")).toBeInTheDocument();
  });
});

