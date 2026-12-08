import { Injectable } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { permissionForRole } from "@signbridge/shared-domain";
import { ApiError } from "../http/api-error.js";
import type { AuthRequest } from "./identity.js";

type Permission = Parameters<typeof permissionForRole>[1];
const StaffPermissions = Reflector.createDecorator<readonly Permission[]>();
export const StaffPermission = (...permissions: Permission[]) => StaffPermissions(permissions);

@Injectable()
export class StaffRoleGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const permissions = this.reflector.get(StaffPermissions, context.getHandler());
    const { identity } = context.switchToHttp().getRequest<AuthRequest>();
    if (!identity || !permissions?.length || !permissions.some(permission => permissionForRole(identity.role, permission))) {
      throw new ApiError(403, "FORBIDDEN", "Access denied");
    }
    return true;
  }
}
