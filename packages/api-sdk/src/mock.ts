import { http, HttpResponse } from "msw";
import {
  attemptSchema, canonicalAttempt, consentSchema, consentScopeMatches, consentPurposeSchema,
  mergeProgress, progressSchema, replayAttempts, type Attempt, type Progress,
} from "@signbridge/shared-domain";
import { MOCK_BASE_URL, MOCK_MODEL, PILOT_LESSON_ID, PILOT_PACK_ID, pilotSigns } from "./fixtures.js";
import {
  assistantChatInput, feedback as feedbackSchema, fingerspellingInput, id,
  learningProfileInput, renderVideoInput, roomJoinInput, searchInput, studioComposeInput,
} from "./contracts.js";
export { MOCK_BASE_URL, PILOT_LESSON_ID, PILOT_PACK_ID, pilotSigns } from "./fixtures.js";

const lesson = { lesson_id: PILOT_LESSON_ID, title: "ASL Pilot", revision: 1, pack_id: PILOT_PACK_ID };
const steps = pilotSigns.slice(0, 3).map((sign, position) => ({ position, sign_id: sign.id, media: [], kind: "watch" }));
const pack = { pack_id: PILOT_PACK_ID, revision: 1, bytes: 0 };
const mockTime = "2026-12-05T00:00:00.000Z";
const error = (status: number, code: string, message: string) =>
  HttpResponse.json({ error: { code, message, request_id: "mock-request" } }, { status });
const unauthorized = () => error(401, "UNAUTHENTICATED", "A mock token is required");
const notFound = () => error(404, "NOT_FOUND", "Unknown resource");
const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\u0111/g, "d");

function page<T>(items: readonly T[], request: Request) {
  const query = new URL(request.url).searchParams;
  const rawOffset = query.get("cursor") ?? "0";
  const rawLimit = query.get("limit") ?? "20";
  const offset = Number(rawOffset);
  const limit = Number(rawLimit);
  if (!/^\d+$/.test(rawOffset) || !/^\d+$/.test(rawLimit) ||
      !Number.isSafeInteger(offset) || !Number.isInteger(limit) || limit < 1 || limit > 50) {
    return error(400, "INVALID_PAGE", "Invalid cursor or limit");
  }
  const next = offset + limit;
  return HttpResponse.json({ items: items.slice(offset, next), next_cursor: next < items.length ? String(next) : null });
}
interface MockAccount {
  attempts: Map<string, Attempt>;
  saved: Set<string>;
  savedLessons: Set<string>;
  progress: Progress | null;
  learningProfile: {
    daily_goal_xp: number;
    level: "beginner" | "intermediate" | "advanced";
    preferred_topics: string[];
    placement_score: number | null;
    updated_at: string | null;
  };
  consents: Map<string, {
    purpose: string; scope_key: string; granted: boolean; terms_version: string;
    granted_at: string | null; revoked_at: string | null; expires_at: string | null;
  }>;
  reverseRequests: Map<string, {
    candidateIds: string[];
    feedback: string | null | undefined;
  }>;
}

interface MockRoom {
  room_id: string;
  invite_code: string;
  host_token: string;
  host_id: string;
  status: "waiting" | "active" | "ended";
  created_at: string;
  expires_at: string;
  participants: Array<{ token: string; user_id: string; role: "host" | "guest"; joined_at: string }>;
}

export function createMockHandlers(baseUrl = MOCK_BASE_URL) {
  const base = baseUrl.replace(/\/$/, "");
  const accounts = new Map<string, MockAccount>();
  const rooms = new Map<string, MockRoom>();
  function accountId(request: Request): string {
    const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "demo";
    return token === "learner-B" ? "2d51725d-915a-4b1f-9449-28151a680b02" : "1d51725d-915a-4b1f-9449-28151a680b01";
  }
  function account(request: Request): MockAccount | undefined {
    const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return undefined;
    const existing = accounts.get(token);
    if (existing) return existing;
    const fresh: MockAccount = {
      attempts: new Map(), saved: new Set(), savedLessons: new Set(), progress: null,
      learningProfile: {
        daily_goal_xp: 30, level: "beginner", preferred_topics: [], placement_score: null, updated_at: null,
      },
      consents: new Map(), reverseRequests: new Map(),
    };
    accounts.set(token, fresh);
    return fresh;
  }
  return [
    http.get(base + "/signs", ({ request }) => {
      const filters = new URL(request.url).searchParams;
      const query = normalize(filters.get("q") ?? "");
      const topic = filters.get("topic");
      return page(pilotSigns.filter(sign => (!topic || sign.topic === topic) &&
        normalize(sign.gloss + " " + sign.meaning_vi).includes(query)), request);
    }),
    http.get(base + "/signs/:id", ({ params }) => {
      const sign = pilotSigns.find(item => item.id === params.id);
      return sign ? HttpResponse.json(sign) : notFound();
    }),
    http.get(base + "/lessons", ({ request }) => page([lesson], request)),
    http.get(base + "/lessons/:id", ({ params, request }) => {
      const rev = new URL(request.url).searchParams.get("revision");
      return params.id === PILOT_LESSON_ID && (rev === null || rev === "1")
        ? HttpResponse.json({ ...lesson, steps, minimum_model_version: MOCK_MODEL }) : notFound();
    }),
    http.get(base + "/packs", ({ request }) => page([pack], request)),
    http.get(base + "/packs/:id/manifest", ({ params, request }) => {
      const rev = new URL(request.url).searchParams.get("revision");
      return params.id === PILOT_PACK_ID && (rev === null || rev === "1") ? HttpResponse.json({
        ...pack, assets: [], model_manifest: { version: MOCK_MODEL, uri: null, fixture_only: true },
      }) : notFound();
    }),
    http.get(base + "/me", ({ request }) => account(request) ? HttpResponse.json({
      id: "1d51725d-915a-4b1f-9449-28151a680b01",
      display_name: "Demo learner", role: "learner", permissions: [], settings: { locale: "vi" },
    }) : unauthorized()),
    http.get(base + "/me/progress", ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const status = new URL(request.url).searchParams.get("status");
      const progress = state.progress;
      return page(progress && (!status || progress.status === status)
        ? [{ lesson_id: PILOT_LESSON_ID, ...progress, updated_at: mockTime }] : [], request);
    }),
    http.put(base + "/me/progress/:id", async ({ request, params }) => {
      const state = account(request);
      if (!state) return unauthorized();
      if (params.id !== PILOT_LESSON_ID) return notFound();
      const input = progressSchema.safeParse(await request.json().catch(() => null));
      if (!input.success) return error(422, "INVALID_PROGRESS", "Invalid progress");
      if (input.data.locked_revision !== 1) return error(409, "REVISION_CONFLICT", "Revision must be 1");
      const status = state.progress ? 200 : 201;
      try {
        state.progress = mergeProgress(state.progress, input.data, steps.length);
      } catch {
        return error(422, "INVALID_PROGRESS", "Invalid step position");
      }
      return HttpResponse.json({ lesson_id: PILOT_LESSON_ID, ...state.progress, updated_at: mockTime }, { status });
    }),
    http.post(base + "/me/attempts", async ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const input = attemptSchema.safeParse(await request.json().catch(() => null));
      if (!input.success) return error(422, "INVALID_ATTEMPT", "Invalid attempt");
      const attempt = input.data;
      const prior = state.attempts.get(attempt.attempt_id);
      if (prior && canonicalAttempt(prior) !== canonicalAttempt(attempt)) {
        return error(409, "ATTEMPT_CONFLICT", "Attempt ID already used");
      }
      if (!pilotSigns.some(sign => sign.id === attempt.sign_id)) return notFound();
      if (attempt.lesson_id !== null && (attempt.lesson_id !== PILOT_LESSON_ID ||
          attempt.lesson_revision !== 1 || !steps.some(step => step.sign_id === attempt.sign_id))) {
        return error(422, "INVALID_LESSON_CONTEXT", "Sign not in lesson revision");
      }
      state.attempts.set(attempt.attempt_id, attempt);
      return HttpResponse.json({ attempt_id: attempt.attempt_id, outcome: attempt.outcome }, { status: prior ? 200 : 201 });
    }),
    http.get(base + "/me/reviews", ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const reviews = replayAttempts([...state.attempts.values()]).reviews;
      return page(reviews.filter(review => Date.parse(review.due_at) <= Date.now())
        .sort((a, b) => a.due_at.localeCompare(b.due_at)), request);
    }),
    http.get(base + "/me/saved-signs", ({ request }) => {
      const state = account(request);
      return state ? page(pilotSigns.filter(sign => state.saved.has(sign.id)), request) : unauthorized();
    }),
    http.put(base + "/me/saved-signs/:id", ({ request, params }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const sign = pilotSigns.find(item => item.id === params.id);
      if (!sign) return notFound();
      state.saved.add(sign.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete(base + "/me/saved-signs/:id", ({ request, params }) => {
      const state = account(request);
      if (!state) return unauthorized();
      if (typeof params.id === "string") state.saved.delete(params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(base + "/me/saved-lessons", ({ request }) => {
      const state = account(request);
      return state ? page(state.savedLessons.has(PILOT_LESSON_ID) ? [lesson] : [], request) : unauthorized();
    }),
    http.put(base + "/me/saved-lessons/:id", ({ request, params }) => {
      const state = account(request);
      if (!state) return unauthorized();
      if (params.id !== PILOT_LESSON_ID) return notFound();
      state.savedLessons.add(params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete(base + "/me/saved-lessons/:id", ({ request, params }) => {
      const state = account(request);
      if (!state) return unauthorized();
      if (typeof params.id === "string") state.savedLessons.delete(params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get(base + "/me/analytics", ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const all = [...state.attempts.values()];
      const xpResult = replayAttempts(all);
      const matched = all.filter(a => a.outcome === "matched").length;
      const total = all.length;
      const accuracy = total > 0 ? Math.round((matched / total) * 1000) / 10 : 0;
      const byDay = new Map<string, { xp: number; attempts: number }>();
      const byTopic = new Map<string, { total: number; matched: number }>();
      for (const item of all) {
        const day = item.occurred_at.slice(0, 10);
        const dayStat = byDay.get(day) ?? { xp: 0, attempts: 0 };
        dayStat.attempts += 1;
        if (item.outcome === "matched") dayStat.xp += 10;
        byDay.set(day, dayStat);
        const sign = pilotSigns.find(s => s.id === item.sign_id);
        const topic = sign?.topic ?? "general";
        const tStat = byTopic.get(topic) ?? { total: 0, matched: 0 };
        tStat.total += 1;
        if (item.outcome === "matched") tStat.matched += 1;
        byTopic.set(topic, tStat);
      }
      const daily_xp = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, v]) => ({ date, ...v }));
      const streak = daily_xp.length > 0 ? daily_xp.length : 0;
      const topic_mastery = [...byTopic.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([topic, v]) => ({
        topic, attempts: v.total, accuracy_percent: v.total > 0 ? Math.round((v.matched / v.total) * 1000) / 10 : 0,
      }));
      return HttpResponse.json({
        current_streak_days: streak,
        longest_streak_days: streak,
        total_xp: xpResult.xp,
        total_attempts: total,
        matched_attempts: matched,
        accuracy_percent: accuracy,
        daily_xp,
        topic_mastery,
      });
    }),
    http.get(base + "/leaderboard", ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const meId = accountId(request);
      const myXp = replayAttempts([...state.attempts.values()]).xp;
      const peers = [
        { user_id: meId, display_name: "Demo learner", total_xp: myXp, is_me: true },
        { user_id: "3d51725d-915a-4b1f-9449-28151a680b03", display_name: "Learner Minh", total_xp: 120, is_me: false },
      ].sort((a, b) => b.total_xp - a.total_xp || a.user_id.localeCompare(b.user_id));
      const entries = peers.map((p, idx) => ({ ...p, rank: idx + 1 }));
      const me = entries.find(e => e.is_me);
      return HttpResponse.json({ entries, my_rank: me?.rank ?? null, my_total_xp: myXp });
    }),
    http.get(base + "/me/learning-profile", ({ request }) => {
      const state = account(request);
      return state ? HttpResponse.json(state.learningProfile) : unauthorized();
    }),
    http.put(base + "/me/learning-profile", async ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const input = learningProfileInput.safeParse(await request.json().catch(() => null));
      if (!input.success) return error(422, "INVALID_LEARNING_PROFILE", "Invalid learning profile");
      state.learningProfile = {
        daily_goal_xp: input.data.daily_goal_xp,
        level: input.data.level,
        preferred_topics: input.data.preferred_topics,
        placement_score: input.data.placement_score ?? null,
        updated_at: mockTime,
      };
      return HttpResponse.json(state.learningProfile);
    }),
    http.get(base + "/me/recommendations", ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const due = replayAttempts([...state.attempts.values()]).reviews.filter(r => Date.parse(r.due_at) <= Date.now()).length;
      return HttpResponse.json({
        level: state.learningProfile.level,
        recommended_daily_xp: state.learningProfile.daily_goal_xp,
        due_reviews_count: due,
        recommendations: [{
          ...lesson,
          reason_vi: state.progress?.status === "in_progress"
            ? "Bạn đang học dở bài này — nên hoàn thành bước tiếp theo."
            : "Bài học phù hợp với trình độ " + state.learningProfile.level + " của bạn.",
          priority: "high",
          completed_steps: state.progress?.current_position ?? 0,
        }],
      });
    }),
    http.post(base + "/assistant/chat", async ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const input = assistantChatInput.safeParse(await request.json().catch(() => null));
      if (!input.success) return error(422, "INVALID_CHAT_INPUT", "Invalid chat message");
      const q = normalize(input.data.message);
      const matches = pilotSigns.filter(s =>
        q.includes(normalize(s.gloss)) || q.includes(normalize(s.meaning_vi)) || q.includes(normalize(s.topic)),
      ).slice(0, 5);
      const picked = matches.length > 0 ? matches : pilotSigns.slice(0, 2);
      const summary = picked.map(s => `${s.gloss.toUpperCase()} (${s.meaning_vi})`).join(", ");
      const reply = input.data.locale === "en"
        ? `Grounded ASL tip: review ${summary} in the Dictionary for slow-motion video guidance.`
        : `Gợi ý ASL từ từ điển: hãy xem video mẫu của ${summary}. Giữ tay trong vùng an toàn và thử tốc độ 0.5x khi luyện.`;
      return HttpResponse.json({
        request_id: globalThis.crypto.randomUUID(),
        reply,
        provider: "fallback",
        referenced_signs: picked.map(({ id: signId, gloss, meaning_vi, topic }) => ({ id: signId, gloss, meaning_vi, topic })),
      });
    }),
    http.get(base + "/me/consents", ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const rawScope = new URL(request.url).searchParams.get("scope_key");
      const scope = id.safeParse(rawScope);
      const scopes = [
        { purpose: "reverse_landmarks", scope_key: "account" },
        { purpose: "training_contribution", scope_key: "account" },
        ...(scope.success ? [{ purpose: "camera", scope_key: scope.data }] : []),
      ];
      return HttpResponse.json(scopes.map(item => state.consents.get(item.purpose + "/" + item.scope_key) ?? {
        ...item, terms_version: "v1", granted: false, granted_at: null, revoked_at: null, expires_at: null,
      }));
    }),
    http.put(base + "/me/consents/:purpose", async ({ request, params }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const purpose = consentPurposeSchema.safeParse(params.purpose);
      const input = consentSchema.safeParse(await request.json().catch(() => null));
      if (!purpose.success || !input.success || !consentScopeMatches(purpose.data, input.data.scope_key)) {
        return error(422, "INVALID_CONSENT", "Invalid consent scope");
      }
      if (input.data.granted && input.data.terms_version !== "v1") {
        return error(409, "TERMS_CHANGED", "Use v1 terms");
      }
      const key = purpose.data + "/" + input.data.scope_key;
      const prior = state.consents.get(key);
      if (prior?.granted === input.data.granted) return HttpResponse.json(prior);
      const record = {
        ...input.data, purpose: purpose.data, granted_at: input.data.granted ? mockTime : prior?.granted_at ?? null,
        revoked_at: input.data.granted ? null : mockTime,
        expires_at: input.data.granted ? "2027-12-05T00:00:00.000Z" : prior?.expires_at ?? null,
      };
      state.consents.set(key, record);
      return HttpResponse.json(record);
    }),
    http.post(base + "/reverse-search", async ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const consentRecord = state.consents.get("reverse_landmarks/account");
      if (!consentRecord?.granted) {
        return error(403, "CONSENT_REQUIRED", "Reverse search requires active reverse_landmarks consent");
      }
      const input = searchInput.safeParse(await request.json().catch(() => null));
      if (!input.success) {
        return error(422, "INVALID_LANDMARK_SHAPE", "Invalid landmark payload");
      }
      const request_id = globalThis.crypto.randomUUID();
      if (input.data.landmarks.length < 2) {
        state.reverseRequests.set(request_id, { candidateIds: [], feedback: undefined });
        return HttpResponse.json({ request_id, status: "insufficient_signal", candidates: [] });
      }
      const scores = [0.92, 0.78, 0.65, 0.51, 0.42];
      const candidates = pilotSigns.slice(0, 5).map((sign, index) => ({
        sign_id: sign.id,
        score: scores[index] ?? 0.4,
      }));
      state.reverseRequests.set(request_id, {
        candidateIds: candidates.map(c => c.sign_id),
        feedback: undefined,
      });
      return HttpResponse.json({ request_id, status: "matched", candidates });
    }),
    http.post(base + "/reverse-search/:id/feedback", async ({ request, params }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const input = feedbackSchema.safeParse(await request.json().catch(() => null));
      if (!input.success) {
        return error(422, "INVALID_FEEDBACK", "Invalid feedback payload");
      }
      const requestId = typeof params.id === "string" ? params.id : "";
      const entry = state.reverseRequests.get(requestId);
      if (!entry) return notFound();
      const selected = input.data.selected_sign_id;
      if (selected !== null && !entry.candidateIds.includes(selected)) {
        return error(422, "INVALID_FEEDBACK", "Selected sign must be one of the returned candidates or null");
      }
      if (entry.feedback !== undefined) {
        if (entry.feedback !== selected) {
          return error(409, "FEEDBACK_CONFLICT", "Feedback was already submitted with a different choice");
        }
        return HttpResponse.json({ selected_sign_id: selected }, { status: 200 });
      }
      entry.feedback = selected;
      return HttpResponse.json({ selected_sign_id: selected }, { status: 201 });
    }),
    http.post(base + "/studio/compose", async ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const input = studioComposeInput.safeParse(await request.json().catch(() => null));
      if (!input.success) {
        return error(422, "INVALID_STUDIO_INPUT", "Invalid studio tokens");
      }
      const tokens = input.data.tokens;
      const mapped = tokens.map(token => {
        const lower = token.toLowerCase();
        if (lower === "not" || lower === "no" || lower === "khong") return "không";
        const found = pilotSigns.find(sign => sign.gloss.toLowerCase() === lower);
        return found ? found.meaning_vi : token;
      });
      const sentence = input.data.locale === "en"
        ? tokens.map(t => t.toLowerCase()).join(" ")
        : mapped.join(" ");
      return HttpResponse.json({
        request_id: globalThis.crypto.randomUUID(),
        status: "ok",
        sentence,
        tokens,
        fallback_reason: null,
        model_version: "mock-studio-v1",
      });
    }),
    http.post(base + "/studio/render-video", async ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const input = renderVideoInput.safeParse(await request.json().catch(() => null));
      if (!input.success) {
        return error(422, "INVALID_STUDIO_INPUT", "Invalid text input for video render");
      }
      const words = input.data.text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .split(/\s+/)
        .filter(Boolean);
      const segments: {
        token: string;
        gloss: string;
        meaning_vi: string;
        sign_id?: string;
        is_fingerspelled: boolean;
        start_ms: number;
        end_ms: number;
      }[] = [];
      const missing_tokens: string[] = [];
      let cursorMs = 0;
      for (const word of words) {
        const match = pilotSigns.find(s => s.gloss.toLowerCase() === word || s.meaning_vi.toLowerCase() === word);
        if (match) {
          const endMs = cursorMs + 1200;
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
        } else {
          missing_tokens.push(word);
        }
      }
      if (segments.length === 0) {
        return error(422, "NO_RENDERABLE_SIGNS", "No words in the sentence have a video clip yet");
      }
      return HttpResponse.json({
        request_id: globalThis.crypto.randomUUID(),
        video_url: "/api/v1/studio/rendered/" + "a".repeat(64) + ".mp4",
        duration_ms: cursorMs,
        gloss_tokens: segments.map(s => s.gloss),
        segments,
        missing_tokens,
        cache_hit: false,
      });
    }),
    http.post(base + "/rooms", ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";
      const userId = accountId(request);
      const room_id = globalThis.crypto.randomUUID();
      const now = new Date();
      const expires = new Date(now.getTime() + 30 * 60_000).toISOString();
      const created_at = now.toISOString();
      const room: MockRoom = {
        room_id,
        invite_code: room_id.slice(0, 8).toUpperCase(),
        host_token: token,
        host_id: userId,
        status: "waiting",
        created_at,
        expires_at: expires,
        participants: [{ token, user_id: userId, role: "host", joined_at: created_at }],
      };
      rooms.set(room_id, room);
      return HttpResponse.json({
        room_id, invite_code: room.invite_code, host_id: userId, status: room.status, created_at, expires_at: expires,
      }, { status: 201 });
    }),
    http.post(base + "/rooms/:id/join", async ({ request, params }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const room = typeof params.id === "string" ? rooms.get(params.id) : undefined;
      if (!room) return notFound();
      if (room.status === "ended") return error(410, "ROOM_ENDED", "The room has ended");
      const input = roomJoinInput.safeParse(await request.json().catch(() => ({})));
      if (!input.success) return error(422, "INVALID_REQUEST", "Invalid join payload");
      const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";
      const userId = accountId(request);
      let member = room.participants.find(p => p.token === token);
      if (!member) {
        if (room.participants.length >= 2) return error(409, "ROOM_FULL", "Room already has two participants");
        if (input.data.invite_code && input.data.invite_code !== room.invite_code) {
          return error(403, "INVALID_INVITE", "Invalid room invite code");
        }
        member = { token, user_id: userId, role: "guest", joined_at: new Date().toISOString() };
        room.participants.push(member);
        room.status = "active";
      }
      return HttpResponse.json({
        room_id: room.room_id,
        role: member.role,
        participants: room.participants.map(({ user_id, role, joined_at }) => ({ user_id, role, joined_at })),
        signaling_url: base.replace(/^http/, "ws") + "/rooms/" + room.room_id + "/ws",
        signaling_ticket: globalThis.crypto.randomUUID(),
        expires_at: room.expires_at,
      });
    }),
    http.post(base + "/rooms/:id/ice-servers", ({ request, params }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const room = typeof params.id === "string" ? rooms.get(params.id) : undefined;
      if (!room) return notFound();
      if (room.status === "ended") return error(410, "ROOM_ENDED", "The room has ended");
      const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";
      if (!room.participants.some(p => p.token === token)) return notFound();
      return HttpResponse.json({
        ice_servers: [{ urls: ["stun:stun.l.google.com:19302"] }],
        ttl_seconds: 300,
        expires_at: new Date(Date.now() + 300_000).toISOString(),
      });
    }),
    http.post(base + "/rooms/:id/end", ({ request, params }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const room = typeof params.id === "string" ? rooms.get(params.id) : undefined;
      if (!room) return notFound();
      const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1] ?? "";
      if (!room.participants.some(p => p.token === token)) return notFound();
      room.status = "ended";
      return HttpResponse.json({ room_id: room.room_id, status: "ended", ended_at: new Date().toISOString() });
    }),
    http.post(base + "/fingerspelling", async ({ request }) => {
      const state = account(request);
      if (!state) return unauthorized();
      const consentRecord = state.consents.get("reverse_landmarks/account");
      if (!consentRecord?.granted) {
        return error(403, "CONSENT_REQUIRED", "Reverse landmark consent is required");
      }
      const input = fingerspellingInput.safeParse(await request.json().catch(() => null));
      if (!input.success) {
        return error(422, "INVALID_LANDMARK_SHAPE", "Invalid landmark payload");
      }
      if (input.data.landmarks.length < 2) {
        return HttpResponse.json({
          request_id: globalThis.crypto.randomUUID(),
          model_version: input.data.model_version,
          status: "insufficient_signal",
          text: "",
          confidence: 0,
        });
      }
      return HttpResponse.json({
        request_id: globalThis.crypto.randomUUID(),
        model_version: input.data.model_version,
        status: "matched",
        text: "ANNA",
        confidence: 0.94,
      });
    }),
  ];
}
