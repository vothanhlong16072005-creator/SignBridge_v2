BEGIN;

ALTER TABLE "sign_revisions"
    ADD COLUMN "reviewer" UUID REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    ADD COLUMN "reviewed_at" TIMESTAMPTZ(3);

ALTER TABLE "media_assets" ADD COLUMN "revoke_reason" TEXT;
CREATE INDEX "media_assets_sign_id_sha256_idx" ON "media_assets" ("sign_id", "sha256");

CREATE OR REPLACE FUNCTION "preserve_approved_media"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF (OLD."reviewed_at" IS NOT NULL AND
        (to_jsonb(OLD) - 'revoked_at' - 'revoke_reason') IS DISTINCT FROM
        (to_jsonb(NEW) - 'revoked_at' - 'revoke_reason'))
        OR (OLD."revoked_at" IS NOT NULL AND (
            NEW."revoked_at" IS DISTINCT FROM OLD."revoked_at"
            OR NEW."revoke_reason" IS DISTINCT FROM OLD."revoke_reason"
        ))
        OR (NEW."revoke_reason" IS NOT NULL AND NEW."revoked_at" IS NULL)
    THEN
        RAISE EXCEPTION 'Approved media is immutable except for revocation' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

COMMIT;
