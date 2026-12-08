import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import type { z } from "zod";
import { AuthGuard } from "../auth/auth.guard.js";
import { CurrentUser } from "../auth/identity.js";
import type { Identity } from "../auth/identity.js";
import { StaffPermission, StaffRoleGuard } from "../auth/staff-role.guard.js";
import { uuid } from "../http/pagination.js";
import { ZodPipe } from "../http/zod.pipe.js";
import { addMediaInput, draftInput, patchDraft, patchMedia, publishInput, revokeInput, staffSignsQuery } from "./staff-input.js";
import { StaffService } from "./staff.service.js";

@Controller("staff")
@UseGuards(AuthGuard, StaffRoleGuard)
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get("signs")
  @StaffPermission("edit", "publish", "revoke")
  list(@Query(new ZodPipe(staffSignsQuery)) query: z.infer<typeof staffSignsQuery>) {
    return this.staff.list(query);
  }

  @Get("signs/:id")
  @StaffPermission("edit", "publish", "revoke")
  detail(@Param("id", new ZodPipe(uuid)) id: string) {
    return this.staff.detail(id);
  }

  @Post("signs")
  @StaffPermission("edit")
  create(@CurrentUser() user: Identity, @Body(new ZodPipe(draftInput)) body: z.infer<typeof draftInput>) {
    return this.staff.create(user.user_id, body);
  }

  @Patch("signs/:id")
  @StaffPermission("edit")
  edit(@CurrentUser() user: Identity, @Param("id", new ZodPipe(uuid)) id: string,
    @Body(new ZodPipe(patchDraft)) body: z.infer<typeof patchDraft>) {
    return this.staff.edit(user.user_id, id, body);
  }

  @Post("signs/:id/media")
  @StaffPermission("edit")
  addMedia(@CurrentUser() user: Identity, @Param("id", new ZodPipe(uuid)) id: string,
    @Body(new ZodPipe(addMediaInput)) body: z.infer<typeof addMediaInput>) {
    return this.staff.addMedia(user.user_id, id, body);
  }

  @Patch("media/:id")
  @StaffPermission("edit")
  editMedia(@CurrentUser() user: Identity, @Param("id", new ZodPipe(uuid)) id: string,
    @Body(new ZodPipe(patchMedia)) body: z.infer<typeof patchMedia>) {
    return this.staff.editMedia(user.user_id, id, body);
  }

  @Post("signs/:id/publish")
  @HttpCode(200)
  @StaffPermission("publish")
  publish(@CurrentUser() user: Identity, @Param("id", new ZodPipe(uuid)) id: string,
    @Body(new ZodPipe(publishInput)) body: z.infer<typeof publishInput>) {
    return this.staff.publish(user.user_id, id, body.expected_revision);
  }

  @Post("media/:id/revoke")
  @HttpCode(200)
  @StaffPermission("revoke")
  revoke(@Param("id", new ZodPipe(uuid)) id: string,
    @Body(new ZodPipe(revokeInput)) body: z.infer<typeof revokeInput>) {
    return this.staff.revoke(id, body.reason);
  }
}
