import { Module } from "@nestjs/common";
import { AuthModule } from "./auth/auth.module.js";
import { AttemptsController } from "./attempts/attempts.controller.js";
import { AttemptsService } from "./attempts/attempts.service.js";
import { LessonsController } from "./lessons/lessons.controller.js";
import { MeController } from "./me/me.controller.js";
import { MeService } from "./me/me.service.js";
import { ConsentsService } from "./me/consents.service.js";
import { SignsController } from "./signs/signs.controller.js";

@Module({
  imports: [AuthModule],
  controllers: [SignsController, LessonsController, MeController, AttemptsController],
  providers: [MeService, ConsentsService, AttemptsService],
})
export class AppModule {}
