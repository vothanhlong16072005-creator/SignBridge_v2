import { Body, Controller, HttpCode, Post, UseGuards } from "@nestjs/common";
import { AuthGuard } from "../auth/auth.guard.js";
import { CurrentUser } from "../auth/identity.js";
import type { Identity } from "../auth/identity.js";
import { FingerspellingService } from "./fingerspelling.service.js";

@Controller("fingerspelling")
@UseGuards(AuthGuard)
export class FingerspellingController {
  constructor(private readonly service: FingerspellingService) {}

  @Post()
  @HttpCode(200)
  recognize(@CurrentUser() user: Identity, @Body() body: unknown) {
    return this.service.recognize(user.user_id, body);
  }
}

