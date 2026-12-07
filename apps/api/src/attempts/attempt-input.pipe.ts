import type { PipeTransform } from "@nestjs/common";
import { attemptSchema } from "@signbridge/shared-domain";
import type { Attempt } from "@signbridge/shared-domain";
import { z } from "zod";
import { ApiError } from "../http/api-error.js";

const lessonPair = z.object({
  lesson_id: attemptSchema.shape.lesson_id.optional(),
  lesson_revision: attemptSchema.shape.lesson_revision.optional(),
});

export class AttemptInputPipe implements PipeTransform<unknown, Attempt> {
  transform(input: unknown): Attempt {
    const pair = lessonPair.safeParse(input);
    if (pair.success && (
      (pair.data.lesson_id === undefined) !== (pair.data.lesson_revision === undefined) ||
      (pair.data.lesson_id === null) !== (pair.data.lesson_revision === null)
    )) {
      throw new ApiError(422, "INVALID_LESSON_CONTEXT", "Lesson ID and revision must be supplied together");
    }
    const parsed = attemptSchema.safeParse(input);
    if (!parsed.success) throw new ApiError(400, "INVALID_REQUEST", "The request is invalid");
    const attempt = parsed.data;
    if ((attempt.lesson_revision ?? 1) > 2_147_483_647) {
      throw new ApiError(422, "INVALID_LESSON_CONTEXT", "The lesson revision is invalid");
    }
    return {
      ...attempt,
      attempt_id: attempt.attempt_id.toLowerCase(),
      sign_id: attempt.sign_id.toLowerCase(),
      lesson_id: attempt.lesson_id?.toLowerCase() ?? null,
      model_version: attempt.model_version ?? null,
    };
  }
}
