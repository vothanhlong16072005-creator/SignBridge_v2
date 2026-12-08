import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MOCK_BASE_URL, PILOT_LESSON_ID } from "@signbridge/api-sdk/mock";
import { ApiProvider } from "@/components/providers/ApiProvider";
import { AccountDashboard } from "@/components/account/AccountDashboard";
import { LessonRunner } from "@/components/lesson/LessonRunner";
import { createWebApiClient } from "@/lib/api/client";
import type { WebAuthAdapter } from "@/lib/auth/firebase";
import { mockServer } from "@/test/setup";

function createFakeAuthAdapter(
  overrides: Partial<WebAuthAdapter> = {},
): WebAuthAdapter {
  return {
    isConfigured: true,
    subscribe: (listener) => {
      listener(null);
      return () => {};
    },
    getCurrentUser: () => null,
    getIdToken: async () => null,
    signInWithEmail: async (email) => ({
      uid: "user-1",
      email,
      displayName: "Learner",
    }),
    registerWithEmail: async (email) => ({
      uid: "user-1",
      email,
      displayName: "Learner",
    }),
    signInWithGoogle: async () => ({
      uid: "user-1",
      email: "google@signbridge.vn",
      displayName: "Learner",
    }),
    signOut: async () => {},
    ...overrides,
  };
}

describe("Task B2.1: Firebase Web Auth, token refresh, 429/503 retry, and 409 conflicts", () => {
  it("force-refreshes token and retries exactly once on 401, never leaking token in error", async () => {
    const authHeaders: string[] = [];
    let tokenValue = "stale-token-secret";
    const refreshToken = vi.fn(async () => {
      tokenValue = "fresh-token-secret";
      return tokenValue;
    });
    const onSessionExpired = vi.fn();

    mockServer.use(
      http.get(`${MOCK_BASE_URL}/me`, ({ request }) => {
        const auth = request.headers.get("Authorization") ?? "";
        authHeaders.push(auth);
        if (auth === "Bearer stale-token-secret") {
          return HttpResponse.json(
            {
              error: {
                code: "UNAUTHENTICATED",
                message: "Expired token",
                request_id: "req-401-1",
              },
            },
            { status: 401 },
          );
        }
        return HttpResponse.json({
          id: "1d51725d-915a-4b1f-9449-28151a680b01",
          display_name: "Refreshed Learner",
          role: "learner",
          permissions: [],
          settings: { locale: "vi" },
        });
      }),
    );

    const client = createWebApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => tokenValue,
      refreshToken,
      onSessionExpired,
      sleep: async () => {},
    });

    const profile = await client.me();
    expect(profile.display_name).toBe("Refreshed Learner");
    expect(refreshToken).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).not.toHaveBeenCalled();
    expect(authHeaders).toEqual([
      "Bearer stale-token-secret",
      "Bearer fresh-token-secret",
    ]);
  });

  it("stops after 1 refresh attempt when retry still returns 401 and notifies session expired", async () => {
    const refreshToken = vi.fn(async () => "still-invalid-token");
    const onSessionExpired = vi.fn();

    mockServer.use(
      http.get(`${MOCK_BASE_URL}/me`, () =>
        HttpResponse.json(
          {
            error: {
              code: "UNAUTHENTICATED",
              message: "Invalid credentials",
              request_id: "req-401-2",
            },
          },
          { status: 401 },
        ),
      ),
    );

    const client = createWebApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => "expired-token",
      refreshToken,
      onSessionExpired,
      sleep: async () => {},
    });

    await expect(client.me()).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHENTICATED",
    });
    expect(refreshToken).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it("retries 429 and 503 responses with backoff before succeeding", async () => {
    let attempts = 0;
    const sleepCalls: number[] = [];

    mockServer.use(
      http.get(`${MOCK_BASE_URL}/lessons`, () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json(
            {
              error: {
                code: "RATE_LIMITED",
                message: "Slow down",
                request_id: "req-429",
              },
            },
            { status: 429, headers: { "Retry-After": "1" } },
          );
        }
        if (attempts === 2) {
          return HttpResponse.json(
            {
              error: {
                code: "UNAVAILABLE",
                message: "Temporary error",
                request_id: "req-503",
              },
            },
            { status: 503 },
          );
        }
        return HttpResponse.json({ items: [], next_cursor: null });
      }),
    );

    const client = createWebApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => "demo-learner",
      baseDelayMs: 100,
      sleep: async (ms) => {
        sleepCalls.push(ms);
      },
    });

    const res = await client.lessons();
    expect(res.items).toEqual([]);
    expect(attempts).toBe(3);
    expect(sleepCalls).toEqual([1000, 200]);
  });

  it("renders unauthenticated sign-in state when MSW mock is disabled and user is not logged in", async () => {
    const fakeAuth = createFakeAuthAdapter({
      subscribe: (listener) => {
        listener(null);
        return () => {};
      },
    });

    render(
      <ApiProvider useMockApiOverride={false} authAdapterOverride={fakeAuth}>
        <AccountDashboard />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Chưa đăng nhập" }),
      ).toBeInTheDocument();
    });
    expect(screen.getByLabelText("Email")).toBeInTheDocument();
    expect(screen.getByLabelText("Mật khẩu")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Đăng nhập" }),
    ).toBeInTheDocument();
  });

  it("handles 409 TERMS_CHANGED with err.termsVersion and allows confirming the new version", async () => {
    const user = userEvent.setup();
    const submittedTerms: string[] = [];

    mockServer.use(
      http.put(`${MOCK_BASE_URL}/me/consents/:purpose`, async ({ request }) => {
        const body = (await request.json()) as {
          purpose?: string;
          scope_key: string;
          granted: boolean;
          terms_version: string;
        };
        submittedTerms.push(body.terms_version);
        if (body.terms_version !== "v2") {
          return HttpResponse.json(
            {
              error: {
                code: "TERMS_CHANGED",
                message: "Terms updated",
                request_id: "req-terms-409",
                terms_version: "v2",
              },
            },
            { status: 409 },
          );
        }
        return HttpResponse.json({
          purpose: "camera",
          scope_key: body.scope_key,
          granted: body.granted,
          terms_version: "v2",
          granted_at: "2026-12-08T00:00:00.000Z",
          revoked_at: null,
          expires_at: "2027-12-08T00:00:00.000Z",
        });
      }),
    );

    render(
      <ApiProvider>
        <AccountDashboard />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Demo learner")).toBeInTheDocument();
    });

    const cameraSwitch = screen.getByRole("switch", {
      name: "Camera trên thiết bị này",
    });
    await user.click(cameraSwitch);

    await waitFor(() => {
      expect(
        screen.getByText(/Điều khoản đã cập nhật lên phiên bản v2/),
      ).toBeInTheDocument();
    });

    const confirmBtn = screen.getByRole("button", {
      name: "Xác nhận điều khoản v2",
    });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(cameraSwitch).toHaveAttribute("aria-checked", "true");
    });
    expect(submittedTerms).toEqual(["v1", "v2"]);
  });

  it("uses ApiError.state directly on 409 REVISION_CONFLICT in LessonRunner", async () => {
    let progressCalls = 0;

    mockServer.use(
      http.get(`${MOCK_BASE_URL}/me/progress`, () => {
        progressCalls += 1;
        return HttpResponse.json({ items: [], next_cursor: null });
      }),
      http.put(`${MOCK_BASE_URL}/me/progress/${PILOT_LESSON_ID}`, () =>
        HttpResponse.json(
          {
            error: {
              code: "REVISION_CONFLICT",
              message: "Conflict with existing locked revision",
              request_id: "req-rev-409",
              state: {
                lesson_id: PILOT_LESSON_ID,
                locked_revision: 1,
                current_position: 2,
                status: "in_progress",
                updated_at: "2026-12-08T00:00:00.000Z",
              },
            },
          },
          { status: 409 },
        ),
      ),
    );

    render(
      <ApiProvider>
        <LessonRunner lessonId={PILOT_LESSON_ID} />
      </ApiProvider>,
    );

    await waitFor(() => {
      expect(
        screen.getByText("Đã đồng bộ phiên bản bài học v1 từ máy chủ."),
      ).toBeInTheDocument();
    });

    expect(screen.getByText("Từ 3 / 3")).toBeInTheDocument();
    // Only the initial GET /me/progress call was needed because err.state was used directly
    expect(progressCalls).toBe(1);
  });
});

