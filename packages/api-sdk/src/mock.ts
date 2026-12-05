import { http, HttpResponse } from "msw";
import {
  attemptSchema, canonicalAttempt, consentSchema, consentScopeMatches, consentPurposeSchema,
  mergeProgress, progressSchema, replayAttempts, type Attempt, type Progress,
} from "@signbridge/shared-domain";
import { MOCK_BASE_URL, MOCK_MODEL, PILOT_LESSON_ID, PILOT_PACK_ID, pilotSigns } from "./fixtures.js";
import { id } from "./contracts.js";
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
  progress: Progress | null;
  consents: Map<string, {
    purpose: string; scope_key: string; granted: boolean; terms_version: string;
    granted_at: string | null; revoked_at: string | null; expires_at: string | null;
  }>;
}

export function createMockHandlers(baseUrl = MOCK_BASE_URL) {
  const base = baseUrl.replace(/\/$/, "");
  const accounts = new Map<string, MockAccount>();
  function account(request: Request): MockAccount | undefined {
    const token = request.headers.get("Authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return undefined;
    const existing = accounts.get(token);
    if (existing) return existing;
    const fresh: MockAccount = { attempts: new Map(), saved: new Set(), progress: null, consents: new Map() };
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
  ];
}
