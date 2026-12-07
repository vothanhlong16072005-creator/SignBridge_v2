import { Injectable } from "@nestjs/common";
import { consentIsActive, consentScopeMatches } from "@signbridge/shared-domain";
import type { Consent, ConsentPurpose } from "@signbridge/shared-domain";
import type { UserConsent } from "../../prisma/generated/client.js";
import { Database } from "../auth/database.js";
import type { UserId } from "../auth/identity.js";
import { readConfig } from "../config.js";
import { ApiError } from "../http/api-error.js";

const dayMs = 86_400_000;
type Scope = Pick<UserConsent, "purpose" | "scope_key">;

function currentConsent(scope: Scope, terms: string, now: Date, row: UserConsent | null) {
  const dates = {
    granted_at: row?.granted_at.toISOString() ?? null,
    revoked_at: row?.revoked_at?.toISOString() ?? null,
    expires_at: row?.expires_at.toISOString() ?? null,
  };
  const terms_version = row?.terms_version ?? terms;
  const granted = dates.granted_at !== null && dates.expires_at !== null &&
    consentIsActive({ ...scope, ...dates, granted_at: dates.granted_at, expires_at: dates.expires_at, terms_version },
      { ...scope, terms_version: terms, at: now.toISOString() });
  return { ...scope, ...dates, terms_version, granted };
}

const latest = [{ granted_at: "desc" }, { revoked_at: { sort: "asc", nulls: "first" } }, { id: "asc" }] as const;

@Injectable()
export class ConsentsService {
  constructor(private readonly database: Database) {}

  async list(userId: UserId, cameraScope: string | undefined) {
    const scopes: Scope[] = [
      { purpose: "reverse_landmarks", scope_key: "account" },
      { purpose: "training_contribution", scope_key: "account" },
    ];
    if (cameraScope && cameraScope !== "account") scopes.push({ purpose: "camera", scope_key: cameraScope });
    const terms = readConfig().CONSENT_TERMS_VERSION;
    const now = new Date();
    return Promise.all(scopes.map(async scope => {
      const row = await this.database.userConsent.findFirst({
        where: { user_id: userId, ...scope }, orderBy: [...latest],
      });
      return currentConsent(scope, terms, now, row);
    }));
  }

  save(userId: UserId, purpose: ConsentPurpose, input: Consent) {
    if (!consentScopeMatches(purpose, input.scope_key)) {
      throw new ApiError(422, "INVALID_CONSENT", "The scope is invalid for this purpose");
    }
    const scope = { purpose, scope_key: input.scope_key.toLowerCase() };
    const terms = readConfig().CONSENT_TERMS_VERSION;
    if (input.granted && input.terms_version !== terms) {
      throw new ApiError(409, "TERMS_CHANGED", "The current consent terms are required", { terms_version: terms });
    }
    return this.database.withUserLock(userId, async tx => {
      const now = new Date();
      const where = { user_id: userId, ...scope };
      const row = await tx.userConsent.findFirst({ where, orderBy: [...latest] });
      const previous = currentConsent(scope, terms, now, row);
      if (input.granted && previous.granted) return previous;

      const open = await tx.userConsent.findFirst({ where: { ...where, revoked_at: null } });
      const closed = open && await tx.userConsent.update({
        where: { id: open.id },
        data: { revoked_at: now, purge_at: new Date(Math.min(open.purge_at.getTime(), now.getTime() + 90 * dayMs)) },
      });
      if (!input.granted) return closed ? currentConsent(scope, terms, now, closed) : previous;

      const expires = new Date(now);
      expires.setUTCFullYear(now.getUTCFullYear() + 1);
      if (expires.getUTCMonth() !== now.getUTCMonth()) expires.setUTCDate(0);
      const created = await tx.userConsent.create({
        data: { ...where, terms_version: terms, granted_at: now, expires_at: expires,
          purge_at: new Date(expires.getTime() + 90 * dayMs) },
      });
      return currentConsent(scope, terms, now, created);
    });
  }
}
