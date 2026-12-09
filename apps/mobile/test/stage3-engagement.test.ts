import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import {
  createMockHandlers,
  MOCK_BASE_URL,
  PILOT_LESSON_ID,
} from "@signbridge/api-sdk/mock";
import { assessFrameLuminance, evaluateHandSafeZone } from "@signbridge/landmark-core";
import { createMobileApiClient } from "@/lib/api/client";

const server = setupServer(...createMockHandlers(MOCK_BASE_URL));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("Stage 3 Mobile engagement SDK and Camera HUD", () => {
  it("drives savedLessons, analytics, and leaderboard against mock backend", async () => {
    const client = createMobileApiClient({
      baseUrl: MOCK_BASE_URL,
      token: async () => "learner-A",
    });

    await client.saveLesson(PILOT_LESSON_ID);
    const saved = await client.savedLessons();
    expect(saved.items).toHaveLength(1);
    expect(saved.items[0]?.lesson_id).toBe(PILOT_LESSON_ID);

    const analytics = await client.analytics();
    expect(analytics.total_xp).toBeGreaterThanOrEqual(0);

    const leaderboard = await client.leaderboard();
    expect(leaderboard.entries.length).toBeGreaterThanOrEqual(1);

    await client.unsaveLesson(PILOT_LESSON_ID);
    expect((await client.savedLessons()).items).toHaveLength(0);
  });

  it("evaluates camera HUD luminance and hand safe zone cleanly", () => {
    expect(assessFrameLuminance([240, 245]).status).toBe("too_bright");
    const frame = new Array(543).fill(null);
    frame[501] = [0.4, 0.4, 0];
    expect(evaluateHandSafeZone([frame]).status).toBe("ok");
  });
});
