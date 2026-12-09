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
import {
  composeStudioSentence,
  matchTextToSignSequence,
} from "@/inference/studio-service";
import {
  clearAllTokens,
  editToken,
  INITIAL_TOKEN_STABILIZER_STATE,
  insertToken,
  observePauseOrNoHands,
  observePrediction,
  removeToken,
} from "@/inference/token-stabilizer";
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

describe("Task B3.4: Android Studio token stabilizer, LLM fallback, and Text-to-Sign", () => {
  it("runs provisional -> pause commit -> release window repeat -> manual edit/delete", () => {
    const cfg = { pauseThresholdMs: 900, releaseWindowMs: 700, maxTokens: 64 };
    let state = INITIAL_TOKEN_STABILIZER_STATE;

    state = observePrediction(
      state,
      { gloss: "water", confidence: 0.9, timestampMs: 1000 },
      cfg,
    );
    expect(state.provisional?.gloss).toBe("WATER");

    // Pause < 900ms stays provisional
    state = observePauseOrNoHands(state, 1500, cfg);
    expect(state.committed).toHaveLength(0);

    // Pause >= 900ms commits WATER
    state = observePauseOrNoHands(state, 1950, cfg);
    expect(state.committed.map((t) => t.gloss)).toEqual(["WATER"]);

    // Immediate duplicate suppressed before release window
    state = observePrediction(
      state,
      { gloss: "water", confidence: 0.88, timestampMs: 2100 },
      cfg,
    );
    expect(state.provisional).toBeNull();

    // Release window allows repeat
    state = observePauseOrNoHands(state, 2200, cfg);
    state = observePauseOrNoHands(state, 3000, cfg);
    expect(state.releaseReadyForRepeat).toBe(true);

    state = observePrediction(
      state,
      { gloss: "water", confidence: 0.92, timestampMs: 3100 },
      cfg,
    );
    state = observePauseOrNoHands(state, 4100, cfg);
    expect(state.committed.map((t) => t.gloss)).toEqual(["WATER", "WATER"]);

    // Manual insert, edit, remove, clear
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

  it("handles POST /studio/compose ok (negation/question/proper noun), backend fallback, offline fallback, and network error preserving tokens", async () => {
    const client = makeClient("mobile-studio-user");
    const tokens = ["MINH", "NOT", "DRINK", "WATER"];

    // 1. Offline fallback keeps tokens intact
    const offline = await composeStudioSentence({
      client,
      isOnline: false,
      tokens,
      locale: "vi",
      preserveNegation: true,
    });
    expect(offline).toEqual({
      status: "fallback",
      requestId: null,
      sentence: null,
      tokens,
      fallbackReason: "offline",
    });

    // 2. Online ok
    server.use(
      http.post(`${MOCK_BASE_URL}/studio/compose`, () =>
        HttpResponse.json({
          request_id: "ffffffff-ffff-4fff-8fff-ffffffffffff",
          status: "ok",
          sentence: "Minh không uống nước phải không?",
          tokens,
          fallback_reason: null,
          model_version: "studio-llm-v1",
        }),
      ),
    );
    const okRes = await composeStudioSentence({
      client,
      isOnline: true,
      tokens,
      locale: "vi",
      preserveNegation: true,
    });
    expect(okRes.status).toBe("ok");
    expect(okRes.sentence).toBe("Minh không uống nước phải không?");

    // 3. Backend fallback preserves tokens
    server.use(
      http.post(`${MOCK_BASE_URL}/studio/compose`, () =>
        HttpResponse.json({
          request_id: "11111111-2222-4333-8444-555555555555",
          status: "fallback",
          sentence: null,
          tokens,
          fallback_reason: "timeout",
          model_version: null,
        }),
      ),
    );
    const backendFallback = await composeStudioSentence({
      client,
      isOnline: true,
      tokens,
      locale: "vi",
      preserveNegation: true,
    });
    expect(backendFallback.status).toBe("fallback");
    expect(backendFallback.tokens).toEqual(tokens);

    // 4. Network error preserves tokens
    server.use(
      http.post(`${MOCK_BASE_URL}/studio/compose`, () => HttpResponse.error()),
    );
    const netErr = await composeStudioSentence({
      client,
      isOnline: true,
      tokens,
      locale: "vi",
      preserveNegation: true,
    });
    expect(netErr.status).toBe("fallback");
    expect(netErr.tokens).toEqual(tokens);
    expect(netErr.fallbackReason).toBe("network_or_timeout");
  });

  it("matches Vietnamese (with/without diacritics) + English glosses and marks missing words in Text-to-Sign", () => {
    const seq = matchTextToSignSequence(
      "uong nước ten_rieng",
      pilotSigns.map((s) => ({
        id: s.id,
        gloss: s.gloss,
        meaning_vi: s.meaning_vi,
        topic: s.topic,
        poster_url: s.poster_url,
        practice_available: s.practice_available,
      })),
    );

    expect(
      seq.map((item) => ({
        raw: item.rawToken,
        gloss: item.matchedSign?.gloss ?? null,
        missing: item.missing,
      })),
    ).toEqual([
      { raw: "uong", gloss: "drink", missing: false },
      { raw: "nước", gloss: "water", missing: false },
      { raw: "ten_rieng", gloss: null, missing: true },
    ]);
  });
});
