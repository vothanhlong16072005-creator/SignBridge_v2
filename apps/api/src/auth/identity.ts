import { createParamDecorator } from "@nestjs/common";
import type { ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import type { Role } from "../../prisma/generated/enums.js";
import { ApiError } from "../http/api-error.js";

export const userIdSchema = z.uuid().brand<"UserId">();
export type UserId = z.infer<typeof userIdSchema>;

export interface Identity {
  user_id: UserId;
  role: Role;
  display_name: string;
  locale: string;
}

export type AuthRequest = Request & { identity?: Identity };

export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): Identity => {
  const identity = context.switchToHttp().getRequest<AuthRequest>().identity;
  if (!identity) throw new ApiError(401, "UNAUTHENTICATED", "A valid ID token is required");
  return identity;
});
