import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { StaffRoleGuard } from "../auth/staff-role.guard.js";
import { StaffController } from "./staff.controller.js";
import { StaffService } from "./staff.service.js";

@Module({
  imports: [AuthModule],
  controllers: [StaffController],
  providers: [StaffRoleGuard, StaffService],
})
export class StaffModule {}
