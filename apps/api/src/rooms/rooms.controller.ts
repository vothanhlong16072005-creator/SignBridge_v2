import { Body, Controller, HttpCode, Param, Post, Req, Res, UseGuards } from "@nestjs/common";
import type { Request, Response } from "express";
import { AuthGuard } from "../auth/auth.guard.js";
import { CurrentUser } from "../auth/identity.js";
import type { Identity } from "../auth/identity.js";
import { RoomsService } from "./rooms.service.js";

@Controller("rooms")
@UseGuards(AuthGuard)
export class RoomsController {
  constructor(private readonly service: RoomsService) {}

  @Post()
  create(@CurrentUser() user: Identity) {
    return this.service.createRoom(user.user_id);
  }

  @Post(":id/join")
  @HttpCode(200)
  join(@CurrentUser() user: Identity, @Param("id") id: string, @Body() body: unknown, @Req() request: Request) {
    const proto = request.protocol || "http";
    const host = request.get("host") ?? "127.0.0.1:3001";
    return this.service.joinRoom(user.user_id, id, body, `${proto}://${host}`);
  }

  @Post(":id/ice-servers")
  @HttpCode(200)
  iceServers(
    @CurrentUser() user: Identity,
    @Param("id") id: string,
    @Res({ passthrough: true }) response: Response,
  ) {
    response.setHeader("Cache-Control", "no-store");
    return this.service.issueIceServers(user.user_id, id);
  }

  @Post(":id/end")
  @HttpCode(200)
  end(@CurrentUser() user: Identity, @Param("id") id: string) {
    return this.service.endRoom(user.user_id, id);
  }
}

