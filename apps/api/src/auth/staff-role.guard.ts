import { Injectable } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { permissionForRole } from "@signbridge/shared-domain";
import { ApiError } from "../http/api-error.js";
import type { AuthRequest } from "./identity.js";

export const StaffPermission = Reflector.createDecorator<Parameters<typeof permissionForRole>[1]>();

@Injectable()
export class StaffRoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const permission = this.reflector.get(StaffPermission, context.getHandler());
    const { identity } = context.switchToHttp().getRequest<AuthRequest>();
    if (!identity || !permission || !permissionForRole(identity.role, permission)) {
      throw new ApiError(403, "FORBIDDEN", "Access denied");
    }
    return true;
  }
}
