import { Body, Controller, Delete, Get, HttpCode, Param, Put, Query, Res, UseGuards } from "@nestjs/common";
import { contracts } from "@signbridge/api-sdk";
import { consentPurposeSchema, consentSchema, permissionForRole, progressSchema } from "@signbridge/shared-domain";
import type { Consent, ConsentPurpose, Progress } from "@signbridge/shared-domain";
import type { Response } from "express";
import { z } from "zod";
import { AuthGuard } from "../auth/auth.guard.js";
import { CurrentUser } from "../auth/identity.js";
import type { Identity } from "../auth/identity.js";
import { pageQuery, uuid } from "../http/pagination.js";
import { ZodPipe } from "../http/zod.pipe.js";
import { ConsentsService } from "./consents.service.js";
import { MeService } from "./me.service.js";
import { RecommendationsService } from "./recommendations.service.js";

const progressQuery = pageQuery.extend({ status: progressSchema.shape.status.optional() });
const progressInput = progressSchema.extend({ locked_revision: progressSchema.shape.locked_revision.max(2_147_483_647) });
const consentQuery = z.strictObject({ scope_key: z.union([uuid, z.literal("account")]).optional() });
const permissions = ["edit", "publish", "revoke"] as const;

@Controller("me")
@UseGuards(AuthGuard)
export class MeController {
  constructor(
    private readonly me: MeService,
    private readonly consents: ConsentsService,
    private readonly recommendationsService: RecommendationsService,
  ) {}

  @Get()
  profile(@CurrentUser() { user_id, display_name, role, locale }: Identity) {
    return { id: user_id, display_name, role, permissions: permissions.filter(permission => permissionForRole(role, permission)),
      settings: { locale } };
  }

  @Get("reviews")
  reviews(@CurrentUser() { user_id }: Identity, @Query(new ZodPipe(pageQuery)) query: z.infer<typeof pageQuery>) {
    return this.me.reviews(user_id, query);
  }

  @Get("progress")
  progress(@CurrentUser() { user_id }: Identity, @Query(new ZodPipe(progressQuery)) query: z.infer<typeof progressQuery>) {
    return this.me.progress(user_id, query);
  }

  @Put("progress/:lessonId")
  async saveProgress(
    @CurrentUser() { user_id }: Identity,
    @Param("lessonId", new ZodPipe(uuid)) lessonId: string,
    @Body(new ZodPipe(progressInput)) progress: Progress,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.me.saveProgress(user_id, lessonId, progress);
    response.status(result.status);
    return result.value;
  }

  @Get("saved-signs")
  savedSigns(@CurrentUser() { user_id }: Identity, @Query(new ZodPipe(pageQuery)) query: z.infer<typeof pageQuery>) {
    return this.me.savedSigns(user_id, query);
  }

  @Put("saved-signs/:signId")
  @HttpCode(204)
  saveSign(@CurrentUser() { user_id }: Identity, @Param("signId", new ZodPipe(uuid)) signId: string) {
    return this.me.saveSign(user_id, signId);
  }

  @Delete("saved-signs/:signId")
  @HttpCode(204)
  unsaveSign(@CurrentUser() { user_id }: Identity, @Param("signId", new ZodPipe(uuid)) signId: string) {
    return this.me.unsaveSign(user_id, signId);
  }

  @Get("saved-lessons")
  savedLessons(@CurrentUser() { user_id }: Identity, @Query(new ZodPipe(pageQuery)) query: z.infer<typeof pageQuery>) {
    return this.me.savedLessons(user_id, query);
  }

  @Put("saved-lessons/:lessonId")
  @HttpCode(204)
  saveLesson(@CurrentUser() { user_id }: Identity, @Param("lessonId", new ZodPipe(uuid)) lessonId: string) {
    return this.me.saveLesson(user_id, lessonId);
  }

  @Delete("saved-lessons/:lessonId")
  @HttpCode(204)
  unsaveLesson(@CurrentUser() { user_id }: Identity, @Param("lessonId", new ZodPipe(uuid)) lessonId: string) {
    return this.me.unsaveLesson(user_id, lessonId);
  }

  @Get("analytics")
  analytics(@CurrentUser() { user_id }: Identity) {
    return this.me.analytics(user_id);
  }

  @Get("learning-profile")
  learningProfile(@CurrentUser() { user_id }: Identity) {
    return this.recommendationsService.getLearningProfile(user_id);
  }

  @Put("learning-profile")
  saveLearningProfile(
    @CurrentUser() { user_id }: Identity,
    @Body(new ZodPipe(contracts.learningProfileInput)) input: z.infer<typeof contracts.learningProfileInput>,
  ) {
    return this.recommendationsService.saveLearningProfile(user_id, input);
  }

  @Get("recommendations")
  recommendations(@CurrentUser() { user_id }: Identity) {
    return this.recommendationsService.getRecommendations(user_id);
  }

  @Get("consents")
  readConsents(@CurrentUser() { user_id }: Identity, @Query(new ZodPipe(consentQuery)) query: z.infer<typeof consentQuery>) {
    return this.consents.list(user_id, query.scope_key);
  }

  @Put("consents/:purpose")
  setConsent(
    @CurrentUser() { user_id }: Identity,
    @Param("purpose", new ZodPipe(consentPurposeSchema)) purpose: ConsentPurpose,
    @Body(new ZodPipe(consentSchema)) input: Consent,
  ) {
    return this.consents.save(user_id, purpose, input);
  }
}
