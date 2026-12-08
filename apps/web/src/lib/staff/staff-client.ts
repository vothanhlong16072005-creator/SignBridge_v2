import { z } from "zod";
import { ApiError, contracts } from "@signbridge/api-sdk";
import type { SignBridgeClient } from "@/lib/api/client";

export const staffSignStatusSchema = z.enum(["draft", "published", "retired"]);
export type StaffSignStatus = z.infer<typeof staffSignStatusSchema>;

export const staffSignItemSchema = z.object({
  id: contracts.id,
  gloss: z.string(),
  meaning_vi: z.string(),
  topic: z.string(),
  status: staffSignStatusSchema,
  revision: contracts.revision,
  instructions_vi: z.string().optional().default(""),
  last_edited_by: contracts.id.nullable().optional().default(null),
  updated_at: z.string().optional(),
  media: z.array(contracts.asset).optional().default([]),
});

export type StaffSignItem = z.infer<typeof staffSignItemSchema>;

export const staffSignPageSchema = contracts.page(staffSignItemSchema);

export interface StaffCmsAdapter {
  listSigns: (status?: StaffSignStatus) => Promise<StaffSignItem[]>;
  getSign: (id: string) => Promise<StaffSignItem>;
  createSign: (
    input: z.infer<typeof contracts.draftInput>,
  ) => Promise<z.infer<typeof contracts.versionResult>>;
  editSign: (
    id: string,
    input: z.infer<typeof contracts.patchSign>,
  ) => Promise<z.infer<typeof contracts.versionResult>>;
  addMedia: (
    id: string,
    input: z.infer<typeof contracts.mediaInput>,
  ) => Promise<z.infer<typeof contracts.asset>>;
  editMedia: (
    mediaId: string,
    input: z.infer<typeof contracts.patchMedia>,
  ) => Promise<z.infer<typeof contracts.asset>>;
  revokeMedia: (
    mediaId: string,
    reason: string,
  ) => Promise<z.infer<typeof contracts.asset>>;
  publishSign: (
    id: string,
    expectedRevision: number,
  ) => Promise<z.infer<typeof contracts.versionResult>>;
}

async function parseErrorResponse(response: Response): Promise<never> {
  const parsed = contracts.errorEnvelope.safeParse(
    await response.json().catch(() => null),
  );
  const details = parsed.success ? parsed.data.error : null;
  throw new ApiError(
    response.status,
    details?.code ?? "HTTP_ERROR",
    details?.message ?? response.statusText,
    details?.request_id ?? null,
    { state: details?.state, termsVersion: details?.terms_version },
  );
}

/**
 * Staff CMS adapter:
 * - Uses official @signbridge/api-sdk endpoints for all mutations.
 * - Uses GET /staff/signs and GET /staff/signs/{id} for listing/reading drafts,
 *   with graceful fallback to public catalog when backend/MSW lacks /staff GET routes.
 */
export function createStaffCmsAdapter(
  client: SignBridgeClient,
  authorizedFetch: (path: string, init?: RequestInit) => Promise<Response>,
): StaffCmsAdapter {
  const localDraftCache = new Map<string, StaffSignItem>();

  return {
    listSigns: async (status) => {
      const query = status ? `?status=${encodeURIComponent(status)}&limit=50` : "?limit=50";
      const response = await authorizedFetch(`/staff/signs${query}`, {
        method: "GET",
      });

      if (response.ok) {
        const parsed = staffSignPageSchema.parse(await response.json());
        return parsed.items;
      }

      if (response.status !== 404) {
        return parseErrorResponse(response);
      }

      // Fallback when GET /staff/signs is not available yet (Wave 1 mock compatibility)
      const fallbackItems: StaffSignItem[] = [...localDraftCache.values()];
      if (!status || status === "published") {
        const publicSigns = await client.signs({ limit: 50 });
        for (const s of publicSigns.items) {
          if (!localDraftCache.has(s.id)) {
            fallbackItems.push({
              id: s.id,
              gloss: s.gloss,
              meaning_vi: s.meaning_vi,
              topic: s.topic,
              status: "published",
              revision: 1,
              instructions_vi: "",
              last_edited_by: null,
              media: [],
            });
          }
        }
      }
      return status
        ? fallbackItems.filter((item) => item.status === status)
        : fallbackItems;
    },

    getSign: async (id) => {
      const response = await authorizedFetch(
        `/staff/signs/${encodeURIComponent(id)}`,
        { method: "GET" },
      );

      if (response.ok) {
        return staffSignItemSchema.parse(await response.json());
      }

      if (response.status !== 404) {
        return parseErrorResponse(response);
      }

      const cached = localDraftCache.get(id);
      if (cached) return cached;

      const detail = await client.sign(id);
      return {
        id: detail.id,
        gloss: detail.gloss,
        meaning_vi: detail.meaning_vi,
        topic: detail.topic,
        status: "published",
        revision: detail.content_revision,
        instructions_vi: detail.instructions_vi,
        last_edited_by: null,
        media: detail.media,
      };
    },

    createSign: async (input) => {
      const result = await client.createSign(input);
      localDraftCache.set(result.id, {
        id: result.id,
        gloss: input.gloss,
        meaning_vi: input.meaning_vi,
        topic: input.topic,
        status: "draft",
        revision: result.revision,
        instructions_vi: "",
        last_edited_by: null,
        media: [],
      });
      return result;
    },

    editSign: async (id, input) => {
      const result = await client.editSign(id, input);
      const cached = localDraftCache.get(id);
      if (cached) {
        localDraftCache.set(id, {
          ...cached,
          gloss: input.gloss ?? cached.gloss,
          meaning_vi: input.meaning_vi ?? cached.meaning_vi,
          topic: input.topic ?? cached.topic,
          revision: result.revision,
        });
      }
      return result;
    },

    addMedia: async (id, input) => {
      const asset = await client.addMedia(id, input);
      const cached = localDraftCache.get(id);
      if (cached) {
        localDraftCache.set(id, {
          ...cached,
          media: [...cached.media, asset],
        });
      }
      return asset;
    },

    editMedia: (mediaId, input) => client.editMedia(mediaId, input),

    revokeMedia: (mediaId, reason) => client.revokeMedia(mediaId, reason),

    publishSign: async (id, expectedRevision) => {
      const result = await client.publishSign(id, expectedRevision);
      const cached = localDraftCache.get(id);
      if (cached) {
        localDraftCache.set(id, {
          ...cached,
          status: "published",
          revision: result.revision,
        });
      }
      return result;
    },
  };
}

