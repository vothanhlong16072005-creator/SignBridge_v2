import { Module } from "@nestjs/common";
import { AuthGuard } from "./auth.guard.js";
import { Database } from "./database.js";
import { FirebaseTokenVerifier } from "./firebase-token-verifier.js";

@Module({
  providers: [Database, FirebaseTokenVerifier, AuthGuard],
  exports: [Database, FirebaseTokenVerifier, AuthGuard],
})
export class AuthModule {}
