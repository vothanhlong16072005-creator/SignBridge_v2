import { Injectable } from "@nestjs/common";
import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { ApiError } from "../http/api-error.js";
import { Database } from "./database.js";
import { FirebaseTokenVerifier } from "./firebase-token-verifier.js";
import { userIdSchema } from "./identity.js";
import type { AuthRequest } from "./identity.js";

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly verifier: FirebaseTokenVerifier, private readonly database: Database) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const token = /^Bearer ([^\s,]+)$/i.exec(request.headers.authorization ?? "")?.[1];
    if (!token) throw new ApiError(401, "UNAUTHENTICATED", "A valid ID token is required");
    const subject = await this.verifier.verify(token);
    const user = await this.database.user.findUnique({
      where: { auth_subject: subject },
      select: { id: true, role: true, display_name: true, locale: true },
    });
    if (!user) throw new ApiError(403, "FORBIDDEN", "Access denied");
    request.identity = {
      user_id: userIdSchema.parse(user.id), role: user.role, display_name: user.display_name, locale: user.locale,
    };
    return true;
  }
}
