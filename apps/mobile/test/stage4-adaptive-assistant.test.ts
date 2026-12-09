import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { setupServer } from "msw/node";
import { createMockHandlers, MOCK_BASE_URL, PILOT_LESSON_ID } from "@signbridge/api-sdk/mock";
import { createMobileApiClient } from "@/lib/api/client";

const server = setupServer(...createMockHandlers(MOCK_BASE_URL));

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("Stage 4 Mobile Adaptive Learning & Assistant SDK", () => {
  it("saves placement learning profile, fetches recommendations, and chats with RAG assistant", async () => {
    const client = createMobileApiClient({
      baseUrl: MOCK_BASE_URL,
      token: async () => "learner-A",
    });

    const saved = await client.saveLearningProfile({
      daily_goal_xp: 50,
      level: "intermediate",
      preferred_topics: ["food"],
      placement_score: 4,
    });
    expect(saved.daily_goal_xp).toBe(50);

    const rec = await client.recommendations();
    expect(rec.level).toBe("intermediate");
    expect(rec.recommendations[0]?.lesson_id).toBe(PILOT_LESSON_ID);

    const chat = await client.assistantChat({ message: "water nghĩa là gì", locale: "vi" });
    expect(chat.provider).toBe("fallback");
    expect(chat.referenced_signs.some(s => s.gloss === "water")).toBe(true);
  });
});

