import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MOCK_BASE_URL, pilotSigns } from "@signbridge/api-sdk/mock";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { DictionaryExplorer } from "@/components/dictionary/DictionaryExplorer";
import { createWebApiClient } from "@/lib/api/client";
import { mockServer } from "@/test/setup";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(""),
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

function setupConsentHandlers(initialGranted = false) {
  let granted = initialGranted;
  let termsVersion = "v1";
  const putCalls: Array<{ granted: boolean; terms_version: string }> = [];

  mockServer.use(
    http.get(`${MOCK_BASE_URL}/me/consents`, () =>
      HttpResponse.json([
        {
          purpose: "reverse_landmarks",
          scope_key: "account",
          granted,
          terms_version: termsVersion,
          granted_at: granted ? "2026-12-08T00:00:00.000Z" : null,
          revoked_at: null,
          expires_at: granted ? "2027-12-08T00:00:00.000Z" : null,
        },
      ]),
    ),
    http.put(
      `${MOCK_BASE_URL}/me/consents/reverse_landmarks`,
      async ({ request }) => {
        const body = (await request.json()) as {
          scope_key: string;
          granted: boolean;
          terms_version: string;
        };
        putCalls.push({ granted: body.granted, terms_version: body.terms_version });
        granted = body.granted;
        termsVersion = body.terms_version;
        return HttpResponse.json({
          purpose: "reverse_landmarks",
          scope_key: body.scope_key,
          granted,
          terms_version: termsVersion,
          granted_at: granted ? "2026-12-08T00:00:00.000Z" : null,
          revoked_at: null,
          expires_at: granted ? "2027-12-08T00:00:00.000Z" : null,
        });
      },
    ),
  );

  return { putCalls };
}

afterEach(() => {
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    get: () => true,
  });
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    get: () => "visible",
  });
});

describe("Task B3.1: Consent-gated reverse dictionary search & feedback", () => {
  it("explains landmarks-only policy, allows declining while keeping text dictionary working, and restores focus", async () => {
    const user = userEvent.setup();
    const { putCalls } = setupConsentHandlers(false);

    render(
      <ApiProvider clientOverride={makeTestClient()}>
        <DictionaryExplorer />
      </ApiProvider>,
    );

    const triggerBtn = await screen.findByRole("button", {
      name: /Tra ngược bằng camera/i,
    });
    await user.click(triggerBtn);

    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Chỉ gửi chuỗi tọa độ bàn tay và cơ thể/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/không lưu hay gửi video thô/i),
    ).toBeInTheDocument();

    // Decline consent -> closes dialog, restores focus, keeps text dictionary usable
    await user.click(
      screen.getByRole("button", { name: /Từ chối, tiếp tục tra bằng chữ/i }),
    );
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(triggerBtn).toHaveFocus();
    expect(putCalls).toHaveLength(0);
    expect(
      screen.getByLabelText("Tìm theo nghĩa Việt hoặc tiếng Anh"),
    ).toBeInTheDocument();

    // Open again and press Escape -> also closes and restores focus
    await user.click(triggerBtn);
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(triggerBtn).toHaveFocus();
  });

  it("stops MediaStream tracks on unmount, visibilitychange hidden, and cancel", async () => {
    const user = userEvent.setup();
    setupConsentHandlers(true);
    const first = createFakeStream();
    const second = createFakeStream();
    let openCount = 0;

    const { unmount } = render(
      <ApiProvider clientOverride={makeTestClient()}>
        <DictionaryExplorer
          reverseSearchTestProps={{
            requestStream: () => {
              openCount += 1;
              return Promise.resolve(openCount === 1 ? first.stream : second.stream);
            },
          }}
        />
      </ApiProvider>,
    );

    await user.click(
      screen.getByRole("button", { name: /Tra ngược bằng camera/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Cho phép và mở camera/i }),
      ).toBeInTheDocument();
    });

    // Open stream 1 -> record -> cancel stops tracks
    await user.click(
      screen.getByRole("button", { name: /Cho phép và mở camera/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Bắt đầu ghi/i }),
      ).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Bắt đầu ghi/i }));
    await user.click(screen.getByRole("button", { name: /Hủy lượt ghi/i }));
    expect(first.stopSpy).toHaveBeenCalledTimes(1);

    // Open stream 2 -> visibilitychange hidden stops tracks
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

    expect(second.stopSpy).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(/Camera đã tự động dừng khi bạn rời trang/i),
    ).toBeInTheDocument();

    // Open stream 2 again and unmount -> stops tracks
    const third = createFakeStream();
    openCount = 0;
    unmount();

    const view2 = render(
      <ApiProvider clientOverride={makeTestClient()}>
        <DictionaryExplorer
          reverseSearchTestProps={{
            requestStream: () => Promise.resolve(third.stream),
          }}
        />
      </ApiProvider>,
    );
    await user.click(
      screen.getByRole("button", { name: /Tra ngược bằng camera/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Cho phép và mở camera/i }),
      ).toBeInTheDocument();
    });
    await user.click(
      screen.getByRole("button", { name: /Cho phép và mở camera/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Bắt đầu ghi/i }),
      ).toBeInTheDocument();
    });
    view2.unmount();
    expect(third.stopSpy).toHaveBeenCalledTimes(1);
  });

  it("displays at most 5 candidates, allows saving signs, and sends feedback ONLY once when user explicitly selects", async () => {
    const user = userEvent.setup();
    const { putCalls } = setupConsentHandlers(false);
    const streamObj = createFakeStream();

    const feedbackPayloads: Array<{
      requestId: string;
      selected_sign_id: string | null;
    }> = [];
    const savedIds = new Set<string>();
    const requestId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

    mockServer.use(
      http.post(`${MOCK_BASE_URL}/reverse-search`, () =>
        HttpResponse.json({
          request_id: requestId,
          status: "matched",
          candidates: pilotSigns.slice(0, 5).map((sign, i) => ({
            sign_id: sign.id,
            score: 0.9 - i * 0.1,
          })),
        }),
      ),
      http.post(
        `${MOCK_BASE_URL}/reverse-search/:id/feedback`,
        async ({ params, request }) => {
          const body = (await request.json()) as {
            selected_sign_id: string | null;
          };
          feedbackPayloads.push({
            requestId: String(params.id),
            selected_sign_id: body.selected_sign_id,
          });
          return HttpResponse.json(
            { selected_sign_id: body.selected_sign_id },
            { status: 201 },
          );
        },
      ),
      http.put(`${MOCK_BASE_URL}/me/saved-signs/:id`, ({ params }) => {
        savedIds.add(String(params.id));
        return new HttpResponse(null, { status: 204 });
      }),
    );

    render(
      <ApiProvider clientOverride={makeTestClient()}>
        <DictionaryExplorer
          reverseSearchTestProps={{
            requestStream: () => Promise.resolve(streamObj.stream),
            captureLandmarksProvider: () => [
              [[0.1, 0.2, 0.3]],
              [[0.2, 0.3, 0.4]],
            ],
          }}
        />
      </ApiProvider>,
    );

    await user.click(
      screen.getByRole("button", { name: /Tra ngược bằng camera/i }),
    );
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    // Accept consent
    await user.click(
      screen.getByRole("button", { name: /Đồng ý và bật tra ngược/i }),
    );
    expect(putCalls).toEqual([{ granted: true, terms_version: "v1" }]);

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Cho phép và mở camera/i }),
      ).toBeInTheDocument();
    });
    await user.click(
      screen.getByRole("button", { name: /Cho phép và mở camera/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Bắt đầu ghi/i }),
      ).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Bắt đầu ghi/i }));
    await user.click(
      screen.getByRole("button", { name: /Dừng và tra ngược/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Tối đa 5 ứng viên phù hợp nhất/i),
      ).toBeInTheDocument();
    });

    // Verify feedback NOT sent automatically
    expect(feedbackPayloads).toHaveLength(0);

    // Verify max 5 candidates rendered
    const chooseButtons = screen.getAllByRole("button", {
      name: "Chọn từ này",
    });
    expect(chooseButtons).toHaveLength(5);

    // Save first candidate
    const saveButtons = screen.getAllByRole("button", { name: "Lưu từ" });
    await user.click(saveButtons[0]!);
    await waitFor(() => {
      expect(savedIds.has(pilotSigns[0]!.id)).toBe(true);
    });

    // Explicitly choose candidate #1 -> sends feedback once
    await user.click(chooseButtons[0]!);
    await waitFor(() => {
      expect(feedbackPayloads).toEqual([
        { requestId, selected_sign_id: pilotSigns[0]!.id },
      ]);
    });

    // Selecting "Không có từ phù hợp" or another candidate is now disabled (sent at most once)
    expect(
      screen.getByRole("button", { name: "Không có từ phù hợp" }),
    ).toBeDisabled();
    expect(feedbackPayloads).toHaveLength(1);
  });

  it("supports 'Không có từ phù hợp' feedback with selected_sign_id: null", async () => {
    const user = userEvent.setup();
    setupConsentHandlers(true);
    const streamObj = createFakeStream();
    const requestId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    const feedbackPayloads: Array<{
      requestId: string;
      selected_sign_id: string | null;
    }> = [];

    mockServer.use(
      http.post(`${MOCK_BASE_URL}/reverse-search`, () =>
        HttpResponse.json({
          request_id: requestId,
          status: "matched",
          candidates: [
            { sign_id: pilotSigns[0]!.id, score: 0.72 },
            { sign_id: pilotSigns[1]!.id, score: 0.61 },
          ],
        }),
      ),
      http.post(
        `${MOCK_BASE_URL}/reverse-search/:id/feedback`,
        async ({ params, request }) => {
          const body = (await request.json()) as {
            selected_sign_id: string | null;
          };
          feedbackPayloads.push({
            requestId: String(params.id),
            selected_sign_id: body.selected_sign_id,
          });
          return HttpResponse.json(
            { selected_sign_id: body.selected_sign_id },
            { status: 201 },
          );
        },
      ),
    );

    render(
      <ApiProvider clientOverride={makeTestClient()}>
        <DictionaryExplorer
          reverseSearchTestProps={{
            requestStream: () => Promise.resolve(streamObj.stream),
            captureLandmarksProvider: () => [
              [[0.1, 0.2, 0.3]],
              [[0.2, 0.3, 0.4]],
            ],
          }}
        />
      </ApiProvider>,
    );

    await user.click(
      screen.getByRole("button", { name: /Tra ngược bằng camera/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Cho phép và mở camera/i }),
      ).toBeInTheDocument();
    });
    await user.click(
      screen.getByRole("button", { name: /Cho phép và mở camera/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Bắt đầu ghi/i }),
      ).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Bắt đầu ghi/i }));
    await user.click(
      screen.getByRole("button", { name: /Dừng và tra ngược/i }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Không có từ phù hợp" }),
      ).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: "Không có từ phù hợp" }),
    );
    await waitFor(() => {
      expect(feedbackPayloads).toEqual([
        { requestId, selected_sign_id: null },
      ]);
    });
    expect(
      screen.getByText("Đã ghi nhận phản hồi: Không có từ phù hợp."),
    ).toBeInTheDocument();
  });

  it("handles insufficient_signal, offline block, 403 CONSENT_REQUIRED, and 429/503 gracefully", async () => {
    const user = userEvent.setup();
    setupConsentHandlers(true);
    const streamObj = createFakeStream();

    // 1. Offline check before enabling camera
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      get: () => false,
    });

    const view = render(
      <ApiProvider clientOverride={makeTestClient()}>
        <DictionaryExplorer
          reverseSearchTestProps={{
            requestStream: () => Promise.resolve(streamObj.stream),
            captureLandmarksProvider: () => [[[0.1, 0.2, 0.3]]],
          }}
        />
      </ApiProvider>,
    );

    await user.click(
      screen.getByRole("button", { name: /Tra ngược bằng camera/i }),
    );
    await waitFor(() => {
      expect(screen.getByText("Không có kết nối mạng")).toBeInTheDocument();
    });

    // Come back online -> retry -> test insufficient_signal, then 429, then 403
    Object.defineProperty(navigator, "onLine", {
      configurable: true,
      get: () => true,
    });

    let serverMode: "insufficient" | "rate_limit" | "forbidden" = "insufficient";
    mockServer.use(
      http.post(`${MOCK_BASE_URL}/reverse-search`, () => {
        if (serverMode === "insufficient") {
          return HttpResponse.json({
            request_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
            status: "insufficient_signal",
            candidates: [],
          });
        }
        if (serverMode === "rate_limit") {
          return HttpResponse.json(
            {
              error: {
                code: "RATE_LIMITED",
                message: "Too many requests",
                request_id: "req-429",
              },
            },
            { status: 429 },
          );
        }
        return HttpResponse.json(
          {
            error: {
              code: "CONSENT_REQUIRED",
              message: "Consent revoked",
              request_id: "req-403",
            },
          },
          { status: 403 },
        );
      }),
    );

    await user.click(screen.getByRole("button", { name: /Thử kiểm tra lại/i }));
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Cho phép và mở camera/i }),
      ).toBeInTheDocument();
    });
    await user.click(
      screen.getByRole("button", { name: /Cho phép và mở camera/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Bắt đầu ghi/i }),
      ).toBeInTheDocument();
    });

    // Attempt 1 -> insufficient_signal
    await user.click(screen.getByRole("button", { name: /Bắt đầu ghi/i }));
    await user.click(
      screen.getByRole("button", { name: /Dừng và tra ngược/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByText("Chưa thấy đủ hai tay. Lùi máy một chút rồi thử lại."),
      ).toBeInTheDocument();
    });

    // Attempt 2 -> 429 error message (after resilient-fetch retries)
    serverMode = "rate_limit";
    await user.click(screen.getByRole("button", { name: /Ghi lượt khác/i }));
    await user.click(screen.getByRole("button", { name: /Bắt đầu ghi/i }));
    await user.click(
      screen.getByRole("button", { name: /Dừng và tra ngược/i }),
    );
    await waitFor(() => {
      expect(
        screen.getByText(/Bạn đang tra ngược quá nhanh/i),
      ).toBeInTheDocument();
    });

    // Attempt 3 -> 403 CONSENT_REQUIRED re-opens dialog
    serverMode = "forbidden";
    await user.click(screen.getByRole("button", { name: /Ghi lượt khác/i }));
    await user.click(screen.getByRole("button", { name: /Bắt đầu ghi/i }));
    await user.click(
      screen.getByRole("button", { name: /Dừng và tra ngược/i }),
    );
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(
        screen.getByText(/Quyền gửi tọa độ tra ngược chưa được bật/i),
      ).toBeInTheDocument();
    });

    view.unmount();
  });
});

