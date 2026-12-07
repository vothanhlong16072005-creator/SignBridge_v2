import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { OnModuleDestroy } from "@nestjs/common";
import { applicationDefault, deleteApp, initializeApp } from "firebase-admin/app";
import type { App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { readConfig } from "../config.js";
import { ApiError } from "../http/api-error.js";

const invalidTokenCodes = new Set([
  "auth/argument-error", "auth/invalid-argument", "auth/invalid-id-token",
  "auth/id-token-expired", "auth/id-token-revoked", "auth/user-disabled", "auth/user-not-found",
]);

@Injectable()
export class FirebaseTokenVerifier implements OnModuleDestroy {
  private app?: App;

  async verify(token: string): Promise<string> {
    const projectId = readConfig().FIREBASE_PROJECT_ID;
    if (!projectId) throw new ApiError(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable");
    try {
      this.app ??= initializeApp({ projectId, credential: applicationDefault() }, randomUUID());
      const decoded = await getAuth(this.app).verifyIdToken(token, true);
      return decoded.uid;
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error &&
        typeof error.code === "string" && invalidTokenCodes.has(error.code)) {
        throw new ApiError(401, "UNAUTHENTICATED", "A valid ID token is required");
      }
      throw new ApiError(503, "AUTH_UNAVAILABLE", "Authentication is temporarily unavailable");
    }
  }

  async onModuleDestroy() {
    if (this.app) await deleteApp(this.app);
  }
}
