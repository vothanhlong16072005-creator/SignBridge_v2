import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { createMockHandlers, MOCK_BASE_URL } from "@signbridge/api-sdk/mock";
import {
  bindCameraAppStateCleanup,
  type AppLifecycleState,
  type AppStateLike,
} from "@/inference/offline-vision";
import {
  checkReverseSearchEligibility,
  executeReverseSearch,
  grantReverseLandmarksConsent,
} from "@/inference/reverse-search-service";
import { composeStudioSentence } from "@/inference/studio-service";
import { createMobileApiClient } from "@/lib/api/client";
import { COLORS, TOUCH_TARGET } from "@/styles/tokens";

const server = setupServer(...createMockHandlers(MOCK_BASE_URL));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

describe("Task B3.6: Mobile WCAG AA contrast, 48dp touch targets & Wave 3 edge cases", () => {
  it("meets WCAG AA contrast >= 4.5:1 and >= 48dp touch targets across mobile design tokens", () => {
    expect(TOUCH_TARGET.minWidth).toBeGreaterThanOrEqual(48);
    expect(TOUCH_TARGET.minHeight).toBeGreaterThanOrEqual(48);

    expect(contrastRatio(COLORS.ink, COLORS.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(COLORS.ink, COLORS.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(COLORS.inkMuted, COLORS.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(COLORS.primaryForeground, COLORS.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(COLORS.success, COLORS.successBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(COLORS.warning, COLORS.warningBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(COLORS.error, COLORS.errorBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(COLORS.surface, COLORS.cameraSurround)).toBeGreaterThanOrEqual(4.5);
  });

  it("handles offline reverse block, 403/409 consent errors, offline Studio fallback, and AppState camera cleanup", async () => {
    const client = createMobileApiClient({
      baseUrl: MOCK_BASE_URL,
      token: () => "mobile-a11y-edge-user",
      sleep: async () => {},
    });

    // Offline reverse search blocked cleanly
    const offlineCheck = await checkReverseSearchEligibility({
      isOnline: false,
      client,
    });
    expect(offlineCheck.status).toBe("offline");

    // 409 TERMS_CHANGED on consent grant
    server.use(
      http.put(`${MOCK_BASE_URL}/me/consents/reverse_landmarks`, () =>
        HttpResponse.json(
          {
            error: {
              code: "TERMS_CHANGED",
              message: "Terms changed",
              request_id: "edge-409",
              terms_version: "v3",
            },
          },
          { status: 409 },
        ),
      ),
    );
    const consent409 = await grantReverseLandmarksConsent({
      client,
      termsVersion: "v1",
    });
    expect(consent409.ok).toBe(false);
    if (!consent409.ok) {
      expect(consent409.termsChangedTo).toBe("v3");
    }

    // 403 CONSENT_REQUIRED during reverse search
    server.use(
      http.post(`${MOCK_BASE_URL}/reverse-search`, () =>
        HttpResponse.json(
          {
            error: {
              code: "CONSENT_REQUIRED",
              message: "Consent required",
              request_id: "edge-403",
            },
          },
          { status: 403 },
        ),
      ),
    );
    const res403 = await executeReverseSearch({
      isOnline: true,
      client,
      landmarks: [
        [[0.1, 0.2, 0.3]],
        [[0.2, 0.3, 0.4]],
      ],
    });
    expect(res403.status).toBe("needs_consent");

    // Offline Studio compose fallback keeps original tokens editable
    const tokens = ["WATER", "NOT", "DRINK"];
    const studioOffline = await composeStudioSentence({
      client,
      isOnline: false,
      tokens,
      locale: "vi",
      preserveNegation: true,
    });
    expect(studioOffline.status).toBe("fallback");
    expect(studioOffline.tokens).toEqual(tokens);

    // AppState background/inactive stops CameraX
    let listener: ((s: AppLifecycleState) => void) | null = null;
    const appState: AppStateLike = {
      addEventListener: (_e, cb) => {
        listener = cb;
        return { remove: vi.fn() };
      },
    };
    const stopSpy = vi.fn();
    const unbind = bindCameraAppStateCleanup(appState, stopSpy);
    listener!("background");
    expect(stopSpy).toHaveBeenCalledTimes(1);
    unbind();
  });
});

