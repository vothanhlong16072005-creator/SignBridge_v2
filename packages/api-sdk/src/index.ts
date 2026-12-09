import { z } from "zod";
import type { Attempt, Consent, ConsentPurpose, Progress } from "@signbridge/shared-domain";
import * as c from "./contracts.js";
export * as contracts from "./contracts.js";

export class ApiError extends Error {
  readonly state?: z.infer<typeof c.progress>;
  readonly termsVersion?: string;
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId: string | null,
    details?: { state?: z.infer<typeof c.progress>; termsVersion?: string },
  ) {
    super(message);
    this.name = "ApiError";
    this.state = details?.state;
    this.termsVersion = details?.termsVersion;
  }
}
type PageQuery = { cursor?: string; limit?: number };
type Query = Record<string, string | number | undefined>;
export interface ClientOptions {
  baseUrl: string;
  token?: () => string | null | Promise<string | null>;
  fetch?: typeof fetch;
}
export function createClient(options: ClientOptions) {
  async function request<T>(method: string, path: string, schema: z.ZodType<T>, body?: unknown, query?: Query): Promise<T> {
    const url = new URL(options.baseUrl.replace(/\/$/, "") + path);
    for (const [key,value] of Object.entries(query ?? {})) if (value !== undefined) url.searchParams.set(key, String(value));
    const headers = new Headers({ Accept: "application/json" });
    const token = await options.token?.();
    if (token) headers.set("Authorization", "Bearer " + token);
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const init: RequestInit = { method, headers };
    if (body !== undefined) init.body = JSON.stringify(body);
    const response = await (options.fetch ?? fetch)(url, init);
    if (!response.ok) {
      const parsed = c.errorEnvelope.safeParse(await response.json().catch(() => null));
      const details = parsed.success ? parsed.data.error : null;
      throw new ApiError(
        response.status,
        details?.code ?? "HTTP_ERROR",
        details?.message ?? response.statusText,
        details?.request_id ?? null,
        { state: details?.state, termsVersion: details?.terms_version },
      );
    }
    return schema.parse(response.status === 204 ? undefined : await response.json());
  }
  const segment = encodeURIComponent;
  return {
    signs: (query?: PageQuery & { q?: string; topic?: string }) => request("GET","/signs",c.page(c.signSummary),undefined,query),
    sign: (id: string) => request("GET","/signs/"+segment(id),c.signDetail),
    lessons: (query?: PageQuery) => request("GET","/lessons",c.page(c.lesson),undefined,query),
    lesson: (id: string, revision?: number) => request("GET","/lessons/"+segment(id),c.lessonDetail,undefined,{revision}),
    me: () => request("GET","/me",c.profile),
    reviews: (query?: PageQuery) => request("GET","/me/reviews",c.page(c.review),undefined,query),
    attempt: (body: Attempt) => request("POST","/me/attempts",c.attemptReceipt,body),
    progress: (query?: PageQuery & {status?: z.infer<typeof c.status>}) => request("GET","/me/progress",c.page(c.progress),undefined,query),
    saveProgress: (id: string, body: Progress) => request("PUT","/me/progress/"+segment(id),c.progress,body),
    savedSigns: (query?: PageQuery) => request("GET","/me/saved-signs",c.page(c.signSummary),undefined,query),
    saveSign: (id: string) => request("PUT","/me/saved-signs/"+segment(id),z.undefined()),
    unsaveSign: (id: string) => request("DELETE","/me/saved-signs/"+segment(id),z.undefined()),
    savedLessons: (query?: PageQuery) => request("GET","/me/saved-lessons",c.page(c.lesson),undefined,query),
    saveLesson: (id: string) => request("PUT","/me/saved-lessons/"+segment(id),z.undefined()),
    unsaveLesson: (id: string) => request("DELETE","/me/saved-lessons/"+segment(id),z.undefined()),
    analytics: () => request("GET","/me/analytics",c.learnerAnalytics),
    learningProfile: () => request("GET","/me/learning-profile",c.learningProfileResult),
    saveLearningProfile: (body: z.input<typeof c.learningProfileInput>) => request("PUT","/me/learning-profile",c.learningProfileResult,body),
    recommendations: () => request("GET","/me/recommendations",c.recommendationsResult),
    assistantChat: (body: z.input<typeof c.assistantChatInput>) => request("POST","/assistant/chat",c.assistantChatResult,body),
    leaderboard: () => request("GET","/leaderboard",c.leaderboardResult),
    consents: (scope_key?: string) => request("GET","/me/consents",z.array(c.consent),undefined,{scope_key}),
    setConsent: (purpose: ConsentPurpose, body: Consent) => request("PUT","/me/consents/"+segment(purpose),c.consent,body),
    packs: (query?: PageQuery) => request("GET","/packs",c.page(c.pack),undefined,query),
    packManifest: (id: string, revision?: number) => request("GET","/packs/"+segment(id)+"/manifest",c.packManifest,undefined,{revision}),
    reverseSearch: (body: z.infer<typeof c.searchInput>) => request("POST","/reverse-search",c.searchResult,body),
    feedback: (id: string, selected_sign_id: string | null) => request("POST","/reverse-search/"+segment(id)+"/feedback",c.feedback,{selected_sign_id}),
    fingerspelling: (body: z.infer<typeof c.fingerspellingInput>) => request("POST","/fingerspelling",c.fingerspellingResult,body),
    studioCompose: (body: z.infer<typeof c.studioComposeInput>) => request("POST","/studio/compose",c.studioComposeResult,body),
    renderStudioVideo: (body: z.input<typeof c.renderVideoInput>) => request("POST","/studio/render-video",c.renderVideoResult,body),
    createRoom: () => request("POST","/rooms",c.roomSummary),
    joinRoom: (id: string, body?: z.infer<typeof c.roomJoinInput>) => request("POST","/rooms/"+segment(id)+"/join",c.roomJoinResult,body ?? {}),
    roomIceServers: (id: string) => request("POST","/rooms/"+segment(id)+"/ice-servers",c.roomIceServers),
    endRoom: (id: string) => request("POST","/rooms/"+segment(id)+"/end",c.roomEndResult),
    staffSigns: (query?: PageQuery & { status?: z.infer<typeof c.staffSignStatus> }) => request("GET","/staff/signs",c.page(c.staffSignItem),undefined,query),
    staffSign: (id: string) => request("GET","/staff/signs/"+segment(id),c.staffSignItem),
    createSign: (body: z.infer<typeof c.draftInput>) => request("POST","/staff/signs",c.versionResult,body),
    editSign: (id: string, body: z.infer<typeof c.patchSign>) => request("PATCH","/staff/signs/"+segment(id),c.versionResult,body),
    addMedia: (id: string, body: z.infer<typeof c.mediaInput>) => request("POST","/staff/signs/"+segment(id)+"/media",c.asset,body),
    editMedia: (id: string, body: z.infer<typeof c.patchMedia>) => request("PATCH","/staff/media/"+segment(id),c.asset,body),
    revokeMedia: (id: string, reason: string) => request("POST","/staff/media/"+segment(id)+"/revoke",c.asset,{reason}),
    publishSign: (id: string, expected_revision: number) => request("POST","/staff/signs/"+segment(id)+"/publish",c.versionResult,{expected_revision}),
  };
}
