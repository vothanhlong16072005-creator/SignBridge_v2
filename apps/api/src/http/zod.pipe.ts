import type { PipeTransform } from "@nestjs/common";
import type { z } from "zod";
import { ApiError } from "./api-error.js";

export class ZodPipe<Schema extends z.ZodType> implements PipeTransform<unknown, z.output<Schema>> {
  constructor(private readonly schema: Schema) {}

  transform(input: unknown): z.output<Schema> {
    const parsed = this.schema.safeParse(input);
    if (!parsed.success) throw new ApiError(400, "INVALID_REQUEST", "The request is invalid");
    return parsed.data;
  }
}
