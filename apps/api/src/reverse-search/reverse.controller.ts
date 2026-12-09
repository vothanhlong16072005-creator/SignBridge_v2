import { Body, Controller, HttpCode, Param, Post, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { AuthGuard } from "../auth/auth.guard.js";
import { CurrentUser } from "../auth/identity.js";
import type { Identity } from "../auth/identity.js";
import { ReverseService } from "./reverse.service.js";

@Controller("reverse-search")
@UseGuards(AuthGuard)
export class ReverseController {
  constructor(private readonly service: ReverseService) {}

  @Post()
  @HttpCode(200)
  search(@CurrentUser() user: Identity, @Body() body: unknown) {
    return this.service.search(user.user_id, body);
  }

  @Post(":id/feedback")
  async feedback(@CurrentUser() user: Identity, @Param("id") id: string, @Body() body: unknown,
    @Res({ passthrough: true }) response: Response) {
    const result = await this.service.feedback(user.user_id, id, body);
    response.status(result.status);
    return result.value;
  }
}
