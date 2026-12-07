import { Body, Controller, Post, Res, UseGuards } from "@nestjs/common";
import type { Attempt } from "@signbridge/shared-domain";
import type { Response } from "express";
import { AuthGuard } from "../auth/auth.guard.js";
import { CurrentUser } from "../auth/identity.js";
import type { Identity } from "../auth/identity.js";
import { AttemptInputPipe } from "./attempt-input.pipe.js";
import { AttemptsService } from "./attempts.service.js";

@Controller("me/attempts")
@UseGuards(AuthGuard)
export class AttemptsController {
  constructor(private readonly attempts: AttemptsService) {}

  @Post()
  async ingest(
    @CurrentUser() { user_id }: Identity,
    @Body(new AttemptInputPipe()) attempt: Attempt,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.attempts.ingest(user_id, attempt);
    response.status(result.status);
    return result.value;
  }
}
