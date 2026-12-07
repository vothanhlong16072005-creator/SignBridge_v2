import { Module } from "@nestjs/common";
import { AuthModule } from "./auth/auth.module.js";
import { LessonsController } from "./lessons/lessons.controller.js";
import { MeController } from "./me/me.controller.js";
import { MeService } from "./me/me.service.js";
import { ConsentsService } from "./me/consents.service.js";
import { SignsController } from "./signs/signs.controller.js";

@Module({
  imports: [AuthModule],
  controllers: [SignsController, LessonsController, MeController],
  providers: [MeService, ConsentsService],
})
export class AppModule {}
