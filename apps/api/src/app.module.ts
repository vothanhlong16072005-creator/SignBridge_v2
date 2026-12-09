import { Module } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import type { ExpressAdapter } from "@nestjs/platform-express";
import { readConfig } from "./config.js";
import { AiClient } from "./reverse-search/ai-client.js";
import { ReverseController } from "./reverse-search/reverse.controller.js";
import { ReverseService } from "./reverse-search/reverse.service.js";
import { AuthModule } from "./auth/auth.module.js";
import { AssistantController } from "./assistant/assistant.controller.js";
import { AssistantService } from "./assistant/assistant.service.js";
import { AttemptsController } from "./attempts/attempts.controller.js";
import { AttemptsService } from "./attempts/attempts.service.js";
import { FingerspellingController } from "./fingerspelling/fingerspelling.controller.js";
import { FingerspellingService } from "./fingerspelling/fingerspelling.service.js";
import { HealthController } from "./health/health.controller.js";
import { LeaderboardController } from "./leaderboard/leaderboard.controller.js";
import { LessonsController } from "./lessons/lessons.controller.js";
import { MeController } from "./me/me.controller.js";
import { MeService } from "./me/me.service.js";
import { RecommendationsService } from "./me/recommendations.service.js";
import { ConsentsService } from "./me/consents.service.js";
import { MediaController } from "./media/media.controller.js";
import { PacksController } from "./packs/packs.controller.js";
import { PacksService } from "./packs/packs.service.js";
import { RoomsController } from "./rooms/rooms.controller.js";
import { RoomsService } from "./rooms/rooms.service.js";
import { SignalingGateway } from "./rooms/signaling.gateway.js";
import { SignsController } from "./signs/signs.controller.js";
import { StaffModule } from "./staff/staff.module.js";
import { StudioController } from "./studio/studio.controller.js";
import { VideoStitcherService } from "./studio/video-stitcher.service.js";

@Module({
  imports: [AuthModule, StaffModule],
  controllers: [
    SignsController,
    LessonsController,
    MeController,
    AttemptsController,
    PacksController,
    ReverseController,
    StudioController,
    RoomsController,
    FingerspellingController,
    MediaController,
    LeaderboardController,
    AssistantController,
    HealthController,
  ],
  providers: [
    MeService,
    ConsentsService,
    AttemptsService,
    PacksService,
    AiClient,
    ReverseService,
    RoomsService,
    SignalingGateway,
    FingerspellingService,
    VideoStitcherService,
    RecommendationsService,
    AssistantService,
  ],
})
export class AppModule {
  constructor(host: HttpAdapterHost<ExpressAdapter>) {
    // Install the larger JSON parser only for landmark uploads, before Nest installs its defaults.
    host.httpAdapter.useBodyParser("json", false, {
      limit: readConfig().REVERSE_MAX_BYTES,
      type: request => request.method === "POST" &&
        /^\/api\/v1\/(?:reverse-search|fingerspelling)\/?(?:\?|$)/i.test(request.url ?? "") &&
        request.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() === "application/json",
    });
    host.httpAdapter.useBodyParser("json", false);
  }
}
