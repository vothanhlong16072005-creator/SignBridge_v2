import { http, HttpResponse } from "msw";
import { contracts } from "@signbridge/api-sdk";
import { createMockHandlers } from "@signbridge/api-sdk/mock";
import { answerAslQuestion } from "@/lib/api/asl-assistant-engine";
import {
  DEFAULT_BROWSER_DUE_GLOSSES,
  getActiveFirebaseUser,
  getActiveLocalAccount,
  RICH_CATALOG_LESSONS,
  RICH_CATALOG_SIGNS,
  RICH_LESSON_DETAIL_BY_ID,
  RICH_SIGN_BY_GLOSS,
  RICH_SIGN_BY_ID,
  saveLocalAccount,
} from "@/lib/api/rich-browser-catalog";

let startPromise: Promise<void> | null = null;

function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\u0111/g, "d");
}

function paginate<T>(items: readonly T[], request: Request) {
  const query = new URL(request.url).searchParams;
  const offset = Math.max(0, Number(query.get("cursor") ?? "0") || 0);
  const limit = Math.min(100, Math.max(1, Number(query.get("limit") ?? "50") || 50));
  const next = offset + limit;
  return HttpResponse.json({
    items: items.slice(offset, next),
    next_cursor: next < items.length ? String(next) : null,
  });
}

function createRichBrowserHandlers(baseUrl: string) {
  const base = baseUrl.replace(/\/$/, "");
  const dueMap = new Map<string, { sign_id: string; skill: "receptive" | "expressive"; due_at: string }>();
  const completedAttempts: Array<{ sign_id: string; outcome: string }> = [];

  for (const seed of DEFAULT_BROWSER_DUE_GLOSSES) {
    const sign = RICH_SIGN_BY_GLOSS.get(seed.gloss);
    if (sign) {
      dueMap.set(`${sign.id}:${seed.skill}`, {
        sign_id: sign.id,
        skill: seed.skill,
        due_at: "2026-12-09T00:00:00.000Z",
      });
    }
  }

  return [
    http.get(base + "/signs", ({ request }) => {
      const filters = new URL(request.url).searchParams;
      const query = normalize(filters.get("q") ?? "");
      const topic = filters.get("topic");
      const filtered = RICH_CATALOG_SIGNS.filter((sign) => {
        if (topic && sign.topic !== topic) return false;
        if (!query) return true;
        const haystack = [
          sign.gloss,
          sign.meaning_vi,
          ...(sign.synonyms ?? []),
        ]
          .map(normalize)
          .join(" ");
        return haystack.includes(query);
      });
      return paginate(filtered, request);
    }),

    http.get(base + "/signs/:id", ({ params }) => {
      const sign = typeof params.id === "string" ? RICH_SIGN_BY_ID.get(params.id) : undefined;
      if (!sign) {
        return HttpResponse.json(
          { error: { code: "NOT_FOUND", message: "Sign not found", request_id: "msw-rich" } },
          { status: 404 },
        );
      }
      return HttpResponse.json(sign);
    }),

    http.get(base + "/lessons", ({ request }) => paginate(RICH_CATALOG_LESSONS, request)),

    http.get(base + "/lessons/:id", ({ params }) => {
      const lesson =
        typeof params.id === "string"
          ? RICH_LESSON_DETAIL_BY_ID.get(params.id)
          : undefined;
      if (!lesson) {
        return HttpResponse.json(
          { error: { code: "NOT_FOUND", message: "Lesson not found", request_id: "msw-rich" } },
          { status: 404 },
        );
      }
      return HttpResponse.json(lesson);
    }),

    http.get(base + "/me", () => {
      const fbUser = getActiveFirebaseUser();
      const profile = getActiveLocalAccount();
      return HttpResponse.json({
        id: profile.id,
        display_name: fbUser?.displayName || fbUser?.email?.split("@")[0] || profile.displayName,
        role: profile.role,
        permissions: [],
        settings: { locale: "en" },
      });
    }),

    http.get(base + "/me/learning-profile", () => {
      const profile = getActiveLocalAccount();
      return HttpResponse.json({
        daily_goal_xp: profile.dailyGoalXp,
        level: profile.level,
        preferred_topics: profile.preferredTopics,
        placement_score: null,
        updated_at: profile.updatedAt,
      });
    }),

    http.put(base + "/me/learning-profile", async ({ request }) => {
      const input = contracts.learningProfileInput.safeParse(await request.json().catch(() => null));
      if (!input.success) {
        return HttpResponse.json(
          { error: { code: "INVALID_LEARNING_PROFILE", message: "Invalid profile", request_id: "msw-rich" } },
          { status: 422 },
        );
      }
      const current = getActiveLocalAccount();
      const updatedAt = new Date().toISOString();
      saveLocalAccount({
        ...current,
        dailyGoalXp: input.data.daily_goal_xp,
        level: input.data.level,
        preferredTopics: input.data.preferred_topics,
        updatedAt,
      });
      return HttpResponse.json({
        daily_goal_xp: input.data.daily_goal_xp,
        level: input.data.level,
        preferred_topics: input.data.preferred_topics,
        placement_score: input.data.placement_score ?? null,
        updated_at: updatedAt,
      });
    }),

    http.get(base + "/me/reviews", ({ request }) =>
      paginate(Array.from(dueMap.values()), request),
    ),

    http.post(base + "/me/attempts", async ({ request }) => {
      const body = (await request.json().catch(() => null)) as {
        attempt_id?: string;
        sign_id?: string;
        skill?: "receptive" | "expressive";
        outcome?: string;
      } | null;
      const attemptId =
        body?.attempt_id ?? globalThis.crypto.randomUUID();
      const signId = body?.sign_id;
      const skill = body?.skill ?? "receptive";
      const outcome = body?.outcome ?? "matched";

      if (signId) {
        completedAttempts.push({ sign_id: signId, outcome });
        const key = `${signId}:${skill}`;
        if (outcome === "matched") {
          dueMap.delete(key);
        } else {
          dueMap.set(key, {
            sign_id: signId,
            skill,
            due_at: new Date().toISOString(),
          });
        }
      }
      return HttpResponse.json({ attempt_id: attemptId, outcome }, { status: 201 });
    }),

    http.get(base + "/me/recommendations", () => {
      const profile = getActiveLocalAccount();
      return HttpResponse.json({
        level: profile.level,
        recommended_daily_xp: profile.dailyGoalXp,
        due_reviews_count: dueMap.size,
        recommendations: RICH_CATALOG_LESSONS.slice(0, 3).map((lesson, idx) => ({
          ...lesson,
          reason_vi:
            idx === 0
              ? "Khởi đầu với 7 ký hiệu chào hỏi thiết yếu kèm video người thật."
              : idx === 1
                ? "Học động từ giao tiếp cơ bản: giúp đỡ, muốn, cần, hiểu, thích."
                : "Mở rộng vốn từ sinh hoạt hằng ngày có hướng dẫn 0.5×.",
          priority: idx === 0 ? "high" : "medium",
          completed_steps: 0,
        })),
      });
    }),

    http.get(base + "/me/analytics", () => {
      const matched = completedAttempts.filter((a) => a.outcome === "matched").length;
      const totalAttempts = 8 + completedAttempts.length;
      const matchedTotal = 7 + matched;
      const xp = 60 + matched * 15;
      const accuracyPercent = Math.round((matchedTotal / totalAttempts) * 100);
      return HttpResponse.json({
        current_streak_days: 3,
        longest_streak_days: 5,
        total_xp: xp,
        total_attempts: totalAttempts,
        matched_attempts: matchedTotal,
        accuracy_percent: accuracyPercent,
        daily_xp: [
          { date: "2026-12-08", xp: 20, attempts: 3 },
          { date: "2026-12-09", xp: 25, attempts: 3 },
          { date: "2026-12-10", xp: 15 + matched * 15, attempts: 2 + completedAttempts.length },
        ],
        topic_mastery: [
          { topic: "greetings", attempts: 4, accuracy_percent: 95 },
          { topic: "daily", attempts: 4 + completedAttempts.length, accuracy_percent: accuracyPercent },
        ],
      });
    }),

    http.get(base + "/leaderboard", () => {
      const fbUser = getActiveFirebaseUser();
      const profile = getActiveLocalAccount();
      const myName = fbUser?.displayName || fbUser?.email?.split("@")[0] || profile.displayName;
      const matched = completedAttempts.filter((a) => a.outcome === "matched").length;
      const myXp = 60 + matched * 15;
      const peers = [
        { user_id: profile.id, display_name: myName, total_xp: myXp, is_me: true },
        { user_id: "2d51725d-915a-4b1f-9449-28151a680b02", display_name: "Maya Lin", total_xp: 240, is_me: false },
        { user_id: "3d51725d-915a-4b1f-9449-28151a680b03", display_name: "Learner Minh", total_xp: 165, is_me: false },
      ].sort((a, b) => b.total_xp - a.total_xp || a.user_id.localeCompare(b.user_id));
      const entries = peers.map((p, idx) => ({ ...p, rank: idx + 1 }));
      const me = entries.find((e) => e.is_me);
      return HttpResponse.json({
        entries,
        my_rank: me?.rank ?? 1,
        my_total_xp: myXp,
      });
    }),

    http.post(base + "/assistant/chat", async ({ request }) => {
      const input = contracts.assistantChatInput.safeParse(await request.json().catch(() => null));
      if (!input.success) {
        return HttpResponse.json(
          { error: { code: "INVALID_CHAT_INPUT", message: "Invalid chat message", request_id: "msw-rich" } },
          { status: 422 },
        );
      }
      return HttpResponse.json(answerAslQuestion(input.data.message, input.data.locale));
    }),

    http.post(base + "/studio/render-video", async ({ request }) => {
      const input = contracts.renderVideoInput.safeParse(await request.json().catch(() => null));
      if (!input.success) {
        return HttpResponse.json(
          { error: { code: "INVALID_STUDIO_INPUT", message: "Invalid text input", request_id: "msw-rich" } },
          { status: 422 },
        );
      }

      const rawWords = input.data.text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .split(/\s+/)
        .filter(Boolean);

      const segments: Array<{
        token: string;
        gloss: string;
        meaning_vi: string;
        sign_id?: string;
        is_fingerspelled: boolean;
        start_ms: number;
        end_ms: number;
      }> = [];
      const missing_tokens: string[] = [];
      let cursorMs = 0;

      for (const word of rawWords) {
        const match =
          RICH_SIGN_BY_GLOSS.get(word) ??
          RICH_CATALOG_SIGNS.find(
            (s) =>
              normalize(s.meaning_vi) === normalize(word) ||
              (s.synonyms ?? []).some((syn) => normalize(syn) === normalize(word)),
          );
        if (match && match.media.length > 0) {
          const endMs = cursorMs + 1400;
          segments.push({
            token: word,
            gloss: match.gloss.toUpperCase(),
            meaning_vi: match.meaning_vi,
            sign_id: match.id,
            is_fingerspelled: false,
            start_ms: cursorMs,
            end_ms: endMs,
          });
          cursorMs = endMs;
        } else if (input.data.fallback_fingerspell && /^[a-z]+$/i.test(word)) {
          let spelledAny = false;
          for (const ch of word.toLowerCase()) {
            const letterSign = RICH_SIGN_BY_GLOSS.get(ch);
            if (letterSign && letterSign.media.length > 0) {
              const endMs = cursorMs + 900;
              segments.push({
                token: ch,
                gloss: letterSign.gloss.toUpperCase(),
                meaning_vi: letterSign.meaning_vi,
                sign_id: letterSign.id,
                is_fingerspelled: true,
                start_ms: cursorMs,
                end_ms: endMs,
              });
              cursorMs = endMs;
              spelledAny = true;
            }
          }
          if (!spelledAny) {
            missing_tokens.push(word);
          }
        } else {
          missing_tokens.push(word);
        }
      }

      if (segments.length === 0) {
        return HttpResponse.json(
          { error: { code: "NO_RENDERABLE_SIGNS", message: "No words matched a sign video clip", request_id: "msw-rich" } },
          { status: 422 },
        );
      }

      const firstSign = segments[0]?.sign_id
        ? RICH_SIGN_BY_ID.get(segments[0].sign_id)
        : undefined;
      const firstUrl = firstSign?.media[0]?.url ?? "/videos/hello.mp4";

      return HttpResponse.json({
        request_id: globalThis.crypto.randomUUID(),
        video_url: firstUrl,
        duration_ms: cursorMs,
        gloss_tokens: segments.map((s) => s.gloss),
        segments,
        missing_tokens,
        cache_hit: true,
      });
    }),
  ];
}

export async function ensureMockWorkerStarted(baseUrl: string): Promise<void> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return;
  }
  if (!startPromise) {
    startPromise = (async () => {
      const { setupWorker } = await import("msw/browser");
      const worker = setupWorker(
        ...createRichBrowserHandlers(baseUrl),
        ...createMockHandlers(baseUrl),
      );
      await worker.start({
        onUnhandledRequest: "bypass",
        quiet: true,
      });
    })();
  }
  return startPromise;
}
