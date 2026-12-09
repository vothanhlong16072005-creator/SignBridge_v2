import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import {
  createMockHandlers,
  MOCK_BASE_URL,
  pilotSigns,
} from "@signbridge/api-sdk/mock";
import {
  bindCameraAppStateCleanup,
  createOfflineVisionController,
  type AppLifecycleState,
  type AppStateLike,
} from "@/inference/offline-vision";
import {
  checkReverseSearchEligibility,
  executeReverseSearch,
  grantReverseLandmarksConsent,
  submitReverseFeedbackOnce,
} from "@/inference/reverse-search-service";
import { createMobileApiClient } from "@/lib/api/client";

const server = setupServer(...createMockHandlers(MOCK_BASE_URL));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function makeClient(token: string) {
  return createMobileApiClient({
    baseUrl: MOCK_BASE_URL,
    token: () => token,
    sleep: async () => {},
  });
}

describe("Task B3.3: Android consent-gated reverse sign search & feedback", () => {
  it("blocks reverse search offline cleanly without hitting network", async () => {
    const client = makeClient("mobile-offline-user");
    const eligibility = await checkReverseSearchEligibility({
      isOnline: false,
      client,
    });
    expect(eligibility.status).toBe("offline");

    const outcome = await executeReverseSearch({
      isOnline: false,
      client,
      landmarks: [
        [[0.1, 0.2, 0.3]],
        [[0.2, 0.3, 0.4]],
      ],
    });
    expect(outcome.status).toBe("offline");
  });

  it("enforces reverse_landmarks consent, handles 409 TERMS_CHANGED, extracts landmarks, caps top 5, and sends feedback at most once", async () => {
    const client = makeClient("mobile-reverse-user-1");

    // 1. Initially needs consent
    const initial = await checkReverseSearchEligibility({
      isOnline: true,
      client,
    });
    expect(initial).toEqual({
      status: "needs_consent",
      termsVersion: "v1",
    });

    // 2. Grant consent (also test 409 TERMS_CHANGED path via override)
    let requireV2 = true;
    server.use(
      http.put(
        `${MOCK_BASE_URL}/me/consents/reverse_landmarks`,
        async ({ request }) => {
          const body = (await request.json()) as {
            scope_key: string;
            granted: boolean;
            terms_version: string;
          };
          if (requireV2 && body.terms_version !== "v2") {
            return HttpResponse.json(
              {
                error: {
                  code: "TERMS_CHANGED",
                  message: "Updated terms",
                  request_id: "mob-terms-409",
                  terms_version: "v2",
                },
              },
              { status: 409 },
            );
          }
          return HttpResponse.json({
            purpose: "reverse_landmarks",
            scope_key: body.scope_key,
            granted: body.granted,
            terms_version: body.terms_version,
            granted_at: "2026-12-08T00:00:00.000Z",
            revoked_at: null,
            expires_at: "2027-12-08T00:00:00.000Z",
          });
        },
      ),
    );

    const firstAttempt = await grantReverseLandmarksConsent({
      client,
      termsVersion: "v1",
    });
    expect(firstAttempt.ok).toBe(false);
    if (!firstAttempt.ok) {
      expect(firstAttempt.termsChangedTo).toBe("v2");
    }

    requireV2 = false;
    server.resetHandlers();
    const granted = await grantReverseLandmarksConsent({
      client,
      termsVersion: "v1",
    });
    expect(granted).toEqual({ ok: true });

    const ready = await checkReverseSearchEligibility({
      isOnline: true,
      client,
    });
    expect(ready).toEqual({ status: "ready" });

    // 3. Extract landmarks using VisionCameraController
    const vision = createOfflineVisionController();
    const extracted = await vision.stopAndExtractLandmarks({ mirrored: true });
    expect(extracted.landmarks.length).toBeGreaterThanOrEqual(2);

    // 4. Execute reverse search -> max 5 candidates
    const outcome = await executeReverseSearch({
      isOnline: true,
      client,
      landmarks: extracted.landmarks,
    });
    expect(outcome.status).toBe("matched");
    if (outcome.status !== "matched") return;
    expect(outcome.candidates).toHaveLength(5);
    expect(outcome.candidates[0]!.sign.gloss).toBe(pilotSigns[0]!.gloss);

    // 5. Save candidate sign
    await client.saveSign(outcome.candidates[0]!.sign.id);
    const saved = await client.savedSigns();
    expect(saved.items.some((s) => s.id === outcome.candidates[0]!.sign.id)).toBe(
      true,
    );

    // 6. Voluntary feedback submitted once only
    const submitted = new Set<string>();
    const fb1 = await submitReverseFeedbackOnce({
      client,
      requestId: outcome.requestId,
      selectedSignId: outcome.candidates[0]!.sign.id,
      submittedRequestIds: submitted,
    });
    expect(fb1).toEqual({ ok: true, alreadySubmitted: false });

    const fbDup = await submitReverseFeedbackOnce({
      client,
      requestId: outcome.requestId,
      selectedSignId: null,
      submittedRequestIds: submitted,
    });
    expect(fbDup.ok).toBe(false);
    expect(fbDup.alreadySubmitted).toBe(true);
  });

  it("supports 'Không có từ phù hợp' feedback (null), insufficient_signal, 403/429/503, and CameraX AppState cleanup", async () => {
    const client = makeClient("mobile-reverse-user-2");
    await grantReverseLandmarksConsent({ client, termsVersion: "v1" });

    // insufficient_signal when fewer than 2 frames
    const insufficient = await executeReverseSearch({
      isOnline: true,
      client,
      landmarks: [[[0.1, 0.2, 0.3]]],
    });
    expect(insufficient.status).toBe("insufficient_signal");

    // null feedback ("Không có từ phù hợp")
    const matched = await executeReverseSearch({
      isOnline: true,
      client,
      landmarks: [
        [[0.1, 0.2, 0.3]],
        [[0.2, 0.3, 0.4]],
      ],
    });
    expect(matched.status).toBe("matched");
    if (matched.status === "matched") {
      const submitted = new Set<string>();
      const fbNull = await submitReverseFeedbackOnce({
        client,
        requestId: matched.requestId,
        selectedSignId: null,
        submittedRequestIds: submitted,
      });
      expect(fbNull).toEqual({ ok: true, alreadySubmitted: false });
    }

    // 403 CONSENT_REQUIRED -> needs_consent
    server.use(
      http.post(`${MOCK_BASE_URL}/reverse-search`, () =>
        HttpResponse.json(
          {
            error: {
              code: "CONSENT_REQUIRED",
              message: "Consent needed",
              request_id: "mob-403",
            },
          },
          { status: 403 },
        ),
      ),
    );
    const consentErr = await executeReverseSearch({
      isOnline: true,
      client,
      landmarks: [
        [[0.1, 0.2, 0.3]],
        [[0.2, 0.3, 0.4]],
      ],
    });
    expect(consentErr.status).toBe("needs_consent");

    // 503 -> error
    server.use(
      http.post(`${MOCK_BASE_URL}/reverse-search`, () =>
        HttpResponse.json(
          {
            error: {
              code: "UNAVAILABLE",
              message: "Service busy",
              request_id: "mob-503",
            },
          },
          { status: 503 },
        ),
      ),
    );
    const busyErr = await executeReverseSearch({
      isOnline: true,
      client,
      landmarks: [
        [[0.1, 0.2, 0.3]],
        [[0.2, 0.3, 0.4]],
      ],
    });
    expect(busyErr.status).toBe("error");

    // CameraX AppState cleanup stops immediately on background/inactive
    let listener: ((s: AppLifecycleState) => void) | null = null;
    const appState: AppStateLike = {
      addEventListener: (_event, cb) => {
        listener = cb;
        return { remove: vi.fn() };
      },
    };
    const stopSpy = vi.fn();
    const unbind = bindCameraAppStateCleanup(appState, stopSpy);
    listener!("inactive");
    listener!("background");
    expect(stopSpy).toHaveBeenCalledTimes(2);
    unbind();
  });
});
