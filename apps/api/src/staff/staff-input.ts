import { z } from "zod";
import { pageQuery } from "../http/pagination.js";

export const staffSignsQuery = pageQuery.extend({
  status: z.enum(["draft", "published", "retired"]).optional(),
});

const requiredText = (max: number) => z.string().trim().min(1).max(max);
const expected_revision = z.int().positive().max(2_147_483_647);
const object_key = requiredText(1024).refine(key => {
  if (/^https?:\/\//i.test(key)) {
    const url = URL.parse(key);
    return Boolean(url && !url.username && !url.password && !url.hash);
  }
  return key.split("/").every(part => part && part !== "." && part !== ".." && !/[\\:\u0000-\u001f]/.test(part));
});

export const draftInput = z.object({
  gloss: requiredText(160),
  meaning_vi: requiredText(2000),
  topic: requiredText(100),
  instructions_vi: z.string().trim().max(4000).optional(),
});

export const patchDraft = draftInput.partial().extend({ expected_revision })
  .refine(({ expected_revision: _, ...changes }) => Object.keys(changes).length > 0);

const mediaFields = z.object({
  kind: z.enum(["poster", "video"]),
  variant_label: requiredText(120),
  is_primary: z.boolean(),
  object_key,
  source: requiredText(1024),
  rights_scope: requiredText(500),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  bytes: z.int().nonnegative(),
});

export const addMediaInput = mediaFields.extend({ expected_revision: expected_revision.optional() });
export const patchMedia = mediaFields.partial().extend({ expected_revision })
  .refine(({ expected_revision: _, ...changes }) => Object.keys(changes).length > 0)
  .refine(input => {
    const includesContentMetadata = input.sha256 !== undefined || input.bytes !== undefined;
    return (!includesContentMetadata && input.object_key === undefined)
      || (input.sha256 !== undefined && input.bytes !== undefined);
  });

export const publishInput = z.object({ expected_revision });
export const revokeInput = z.object({ reason: requiredText(1000) });
