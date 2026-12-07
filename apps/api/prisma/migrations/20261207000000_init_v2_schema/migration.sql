BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('learner', 'editor', 'reviewer', 'admin');

-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('draft', 'published', 'retired');

-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('video', 'poster');

-- CreateEnum
CREATE TYPE "StepKind" AS ENUM ('watch', 'recall', 'practice');

-- CreateEnum
CREATE TYPE "ModelRole" AS ENUM ('practice', 'reverse', 'spelling');

-- CreateEnum
CREATE TYPE "Skill" AS ENUM ('receptive', 'expressive');

-- CreateEnum
CREATE TYPE "Outcome" AS ENUM ('matched', 'incorrect', 'insufficient_signal', 'skipped');

-- CreateEnum
CREATE TYPE "ProgressStatus" AS ENUM ('in_progress', 'completed');

-- CreateEnum
CREATE TYPE "ConsentPurpose" AS ENUM ('camera', 'reverse_landmarks', 'training_contribution');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "auth_subject" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "locale" TEXT NOT NULL DEFAULT 'vi',
    "role" "Role" NOT NULL DEFAULT 'learner',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signs" (
    "id" UUID NOT NULL,
    "gloss" TEXT NOT NULL,
    "meaning_vi" TEXT NOT NULL,
    "normalized_search" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'draft',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "published_revision" INTEGER,
    "last_edited_by" UUID NOT NULL,

    CONSTRAINT "signs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sign_revisions" (
    "sign_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "last_edited_by" UUID NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'draft',
    "gloss" TEXT NOT NULL,
    "meaning_vi" TEXT NOT NULL,
    "normalized_search" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "instructions_vi" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "sign_revisions_pkey" PRIMARY KEY ("sign_id","revision")
);

-- CreateTable
CREATE TABLE "sign_aliases" (
    "sign_id" UUID NOT NULL,
    "locale" TEXT NOT NULL,
    "normalized_alias" TEXT NOT NULL,

    CONSTRAINT "sign_aliases_pkey" PRIMARY KEY ("sign_id","locale","normalized_alias")
);

-- CreateTable
CREATE TABLE "media_assets" (
    "id" UUID NOT NULL,
    "sign_id" UUID NOT NULL,
    "kind" "MediaKind" NOT NULL,
    "variant_label" TEXT NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "object_key" TEXT NOT NULL,
    "bytes" BIGINT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "source" TEXT NOT NULL,
    "rights_scope" TEXT NOT NULL,
    "reviewer" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sign_revision_media" (
    "sign_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "asset_id" UUID NOT NULL,
    "variant_label" TEXT NOT NULL,
    "is_primary" BOOLEAN NOT NULL,
    "kind" "MediaKind" NOT NULL,

    CONSTRAINT "sign_revision_media_pkey" PRIMARY KEY ("sign_id","revision","asset_id")
);

-- CreateTable
CREATE TABLE "lessons" (
    "id" UUID NOT NULL,

    CONSTRAINT "lessons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_revisions" (
    "lesson_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "published_at" TIMESTAMPTZ(3),
    "minimum_model_version" TEXT NOT NULL,

    CONSTRAINT "lesson_revisions_pkey" PRIMARY KEY ("lesson_id","revision")
);

-- CreateTable
CREATE TABLE "lesson_steps" (
    "lesson_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "sign_id" UUID NOT NULL,
    "kind" "StepKind" NOT NULL,

    CONSTRAINT "lesson_steps_pkey" PRIMARY KEY ("lesson_id","revision","position")
);

-- CreateTable
CREATE TABLE "model_versions" (
    "version" TEXT NOT NULL,
    "manifest_hash" CHAR(64) NOT NULL,
    "role" "ModelRole" NOT NULL,
    "manifest" JSONB NOT NULL,
    "manifest_uri" TEXT,

    CONSTRAINT "model_versions_pkey" PRIMARY KEY ("version")
);

-- CreateTable
CREATE TABLE "model_labels" (
    "version" TEXT NOT NULL,
    "label_index" INTEGER NOT NULL,
    "sign_id" UUID NOT NULL,

    CONSTRAINT "model_labels_pkey" PRIMARY KEY ("version","label_index")
);

-- CreateTable
CREATE TABLE "attempts" (
    "user_id" UUID NOT NULL,
    "attempt_id" UUID NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "sign_id" UUID NOT NULL,
    "skill" "Skill" NOT NULL,
    "outcome" "Outcome" NOT NULL,
    "assisted" BOOLEAN NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lesson_id" UUID,
    "lesson_revision" INTEGER,
    "model_version" TEXT,

    CONSTRAINT "attempts_pkey" PRIMARY KEY ("user_id","attempt_id")
);

-- CreateTable
CREATE TABLE "user_lesson_progress" (
    "user_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "locked_revision" INTEGER NOT NULL,
    "current_position" INTEGER NOT NULL,
    "status" "ProgressStatus" NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_lesson_progress_pkey" PRIMARY KEY ("user_id","lesson_id")
);

-- CreateTable
CREATE TABLE "user_saved_signs" (
    "user_id" UUID NOT NULL,
    "sign_id" UUID NOT NULL,
    "saved_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_saved_signs_pkey" PRIMARY KEY ("user_id","sign_id")
);

-- CreateTable
CREATE TABLE "user_consents" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "purpose" "ConsentPurpose" NOT NULL,
    "scope_key" TEXT NOT NULL,
    "terms_version" TEXT NOT NULL,
    "granted_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "purge_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "user_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "packs" (
    "id" UUID NOT NULL,

    CONSTRAINT "packs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pack_revisions" (
    "pack_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "bytes" BIGINT NOT NULL,
    "manifest_key" TEXT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "model_version" TEXT NOT NULL,
    "published_at" TIMESTAMPTZ(3),

    CONSTRAINT "pack_revisions_pkey" PRIMARY KEY ("pack_id","revision")
);

-- CreateTable
CREATE TABLE "pack_lessons" (
    "pack_id" UUID NOT NULL,
    "pack_revision" INTEGER NOT NULL,
    "lesson_id" UUID NOT NULL,
    "lesson_revision" INTEGER NOT NULL,

    CONSTRAINT "pack_lessons_pkey" PRIMARY KEY ("pack_id","pack_revision","lesson_id","lesson_revision")
);

-- CreateTable
CREATE TABLE "reverse_requests" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "model_version" TEXT NOT NULL,
    "candidate_sign_ids" UUID[],
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reverse_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reverse_feedback" (
    "request_id" UUID NOT NULL,
    "selected_sign_id" UUID,
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reverse_feedback_pkey" PRIMARY KEY ("request_id")
);

-- CreateTable
CREATE TABLE "review_state" (
    "user_id" UUID NOT NULL,
    "sign_id" UUID NOT NULL,
    "skill" "Skill" NOT NULL,
    "ease" DOUBLE PRECISION NOT NULL,
    "interval_days" INTEGER NOT NULL,
    "repetitions" INTEGER NOT NULL,
    "due_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "review_state_pkey" PRIMARY KEY ("user_id","sign_id","skill")
);

-- CreateTable
CREATE TABLE "xp_events" (
    "user_id" UUID NOT NULL,
    "attempt_id" UUID NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,

    CONSTRAINT "xp_events_pkey" PRIMARY KEY ("user_id","attempt_id","reason")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_auth_subject_key" ON "users"("auth_subject");

-- CreateIndex
CREATE INDEX "signs_normalized_search_idx" ON "signs"("normalized_search");

-- CreateIndex
CREATE INDEX "signs_topic_status_idx" ON "signs"("topic", "status");

-- CreateIndex
CREATE INDEX "sign_revisions_topic_status_idx" ON "sign_revisions"("topic", "status");

-- CreateIndex
CREATE INDEX "sign_revisions_normalized_search_idx" ON "sign_revisions"("normalized_search");

-- CreateIndex
CREATE INDEX "sign_aliases_normalized_alias_idx" ON "sign_aliases"("normalized_alias");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_sign_id_id_key" ON "media_assets"("sign_id", "id");

-- CreateIndex
CREATE INDEX "model_labels_sign_id_idx" ON "model_labels"("sign_id");

-- CreateIndex
CREATE INDEX "attempts_user_id_sign_id_skill_occurred_at_attempt_id_idx" ON "attempts"("user_id", "sign_id", "skill", "occurred_at", "attempt_id");

-- CreateIndex
CREATE INDEX "user_lesson_progress_user_id_status_updated_at_lesson_id_idx" ON "user_lesson_progress"("user_id", "status", "updated_at" DESC, "lesson_id");

-- CreateIndex
CREATE INDEX "user_lesson_progress_user_id_updated_at_lesson_id_idx" ON "user_lesson_progress"("user_id", "updated_at" DESC, "lesson_id");

-- CreateIndex
CREATE INDEX "user_saved_signs_user_id_saved_at_sign_id_idx" ON "user_saved_signs"("user_id", "saved_at" DESC, "sign_id");

-- CreateIndex
CREATE INDEX "user_consents_user_id_purpose_scope_key_granted_at_idx" ON "user_consents"("user_id", "purpose", "scope_key", "granted_at" DESC);

-- CreateIndex
CREATE INDEX "user_consents_purge_at_idx" ON "user_consents"("purge_at");

-- CreateIndex
CREATE UNIQUE INDEX "pack_lessons_lesson_id_lesson_revision_key" ON "pack_lessons"("lesson_id", "lesson_revision");

-- CreateIndex
CREATE INDEX "reverse_requests_expires_at_idx" ON "reverse_requests"("expires_at");

-- CreateIndex
CREATE INDEX "review_state_user_id_due_at_sign_id_skill_idx" ON "review_state"("user_id", "due_at", "sign_id", "skill");

-- AddForeignKey
ALTER TABLE "signs" ADD CONSTRAINT "signs_last_edited_by_fkey" FOREIGN KEY ("last_edited_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signs" ADD CONSTRAINT "signs_id_published_revision_fkey" FOREIGN KEY ("id", "published_revision") REFERENCES "sign_revisions"("sign_id", "revision") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sign_revisions" ADD CONSTRAINT "sign_revisions_sign_id_fkey" FOREIGN KEY ("sign_id") REFERENCES "signs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sign_revisions" ADD CONSTRAINT "sign_revisions_last_edited_by_fkey" FOREIGN KEY ("last_edited_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sign_aliases" ADD CONSTRAINT "sign_aliases_sign_id_fkey" FOREIGN KEY ("sign_id") REFERENCES "signs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_sign_id_fkey" FOREIGN KEY ("sign_id") REFERENCES "signs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_reviewer_fkey" FOREIGN KEY ("reviewer") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sign_revision_media" ADD CONSTRAINT "sign_revision_media_sign_id_revision_fkey" FOREIGN KEY ("sign_id", "revision") REFERENCES "sign_revisions"("sign_id", "revision") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sign_revision_media" ADD CONSTRAINT "sign_revision_media_sign_id_asset_id_fkey" FOREIGN KEY ("sign_id", "asset_id") REFERENCES "media_assets"("sign_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_revisions" ADD CONSTRAINT "lesson_revisions_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_revisions" ADD CONSTRAINT "lesson_revisions_minimum_model_version_fkey" FOREIGN KEY ("minimum_model_version") REFERENCES "model_versions"("version") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_steps" ADD CONSTRAINT "lesson_steps_lesson_id_revision_fkey" FOREIGN KEY ("lesson_id", "revision") REFERENCES "lesson_revisions"("lesson_id", "revision") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_steps" ADD CONSTRAINT "lesson_steps_sign_id_fkey" FOREIGN KEY ("sign_id") REFERENCES "signs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "model_labels" ADD CONSTRAINT "model_labels_version_fkey" FOREIGN KEY ("version") REFERENCES "model_versions"("version") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "model_labels" ADD CONSTRAINT "model_labels_sign_id_fkey" FOREIGN KEY ("sign_id") REFERENCES "signs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_sign_id_fkey" FOREIGN KEY ("sign_id") REFERENCES "signs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_lesson_id_lesson_revision_fkey" FOREIGN KEY ("lesson_id", "lesson_revision") REFERENCES "lesson_revisions"("lesson_id", "revision") MATCH FULL ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attempts" ADD CONSTRAINT "attempts_model_version_fkey" FOREIGN KEY ("model_version") REFERENCES "model_versions"("version") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_lesson_progress" ADD CONSTRAINT "user_lesson_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_lesson_progress" ADD CONSTRAINT "user_lesson_progress_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_lesson_progress" ADD CONSTRAINT "user_lesson_progress_lesson_id_locked_revision_fkey" FOREIGN KEY ("lesson_id", "locked_revision") REFERENCES "lesson_revisions"("lesson_id", "revision") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_saved_signs" ADD CONSTRAINT "user_saved_signs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_saved_signs" ADD CONSTRAINT "user_saved_signs_sign_id_fkey" FOREIGN KEY ("sign_id") REFERENCES "signs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_consents" ADD CONSTRAINT "user_consents_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pack_revisions" ADD CONSTRAINT "pack_revisions_pack_id_fkey" FOREIGN KEY ("pack_id") REFERENCES "packs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pack_revisions" ADD CONSTRAINT "pack_revisions_model_version_fkey" FOREIGN KEY ("model_version") REFERENCES "model_versions"("version") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pack_lessons" ADD CONSTRAINT "pack_lessons_pack_id_pack_revision_fkey" FOREIGN KEY ("pack_id", "pack_revision") REFERENCES "pack_revisions"("pack_id", "revision") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pack_lessons" ADD CONSTRAINT "pack_lessons_lesson_id_lesson_revision_fkey" FOREIGN KEY ("lesson_id", "lesson_revision") REFERENCES "lesson_revisions"("lesson_id", "revision") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reverse_requests" ADD CONSTRAINT "reverse_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reverse_requests" ADD CONSTRAINT "reverse_requests_model_version_fkey" FOREIGN KEY ("model_version") REFERENCES "model_versions"("version") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reverse_feedback" ADD CONSTRAINT "reverse_feedback_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "reverse_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reverse_feedback" ADD CONSTRAINT "reverse_feedback_selected_sign_id_fkey" FOREIGN KEY ("selected_sign_id") REFERENCES "signs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_state" ADD CONSTRAINT "review_state_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_state" ADD CONSTRAINT "review_state_sign_id_fkey" FOREIGN KEY ("sign_id") REFERENCES "signs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "xp_events" ADD CONSTRAINT "xp_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "xp_events" ADD CONSTRAINT "xp_events_user_id_attempt_id_fkey" FOREIGN KEY ("user_id", "attempt_id") REFERENCES "attempts"("user_id", "attempt_id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "user_lesson_progress" ADD CONSTRAINT "progress_position_nonnegative" CHECK ("current_position" >= 0);
ALTER TABLE "lesson_steps" ADD CONSTRAINT "lesson_step_position_nonnegative" CHECK ("position" >= 0);
ALTER TABLE "model_labels" ADD CONSTRAINT "model_label_index_nonnegative" CHECK ("label_index" >= 0);
ALTER TABLE "media_assets" ADD CONSTRAINT "media_bytes_nonnegative" CHECK ("bytes" >= 0);
ALTER TABLE "pack_revisions" ADD CONSTRAINT "pack_bytes_nonnegative" CHECK ("bytes" >= 0);
ALTER TABLE "user_consents" ADD CONSTRAINT "consent_scope_matches_purpose" CHECK (
    ("purpose" = 'camera' AND "scope_key" ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
    OR ("purpose" <> 'camera' AND "scope_key" = 'account')
);

CREATE UNIQUE INDEX "one_primary_poster_per_sign_revision"
    ON "sign_revision_media" ("sign_id", "revision") WHERE "is_primary" AND "kind" = 'poster';
CREATE UNIQUE INDEX "one_primary_video_per_variant_revision"
    ON "sign_revision_media" ("sign_id", "revision", "variant_label") WHERE "is_primary" AND "kind" = 'video';
CREATE UNIQUE INDEX "one_open_consent_per_scope"
    ON "user_consents" ("user_id", "purpose", "scope_key") WHERE "revoked_at" IS NULL;

CREATE FUNCTION "preserve_approved_media"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD."reviewed_at" IS NOT NULL AND (
        (to_jsonb(OLD) - 'revoked_at') IS DISTINCT FROM (to_jsonb(NEW) - 'revoked_at')
        OR (OLD."revoked_at" IS NOT NULL AND NEW."revoked_at" IS DISTINCT FROM OLD."revoked_at")
    ) THEN
        RAISE EXCEPTION 'Approved media is immutable except for revocation' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "approved_media_immutable" BEFORE UPDATE ON "media_assets"
    FOR EACH ROW EXECUTE FUNCTION "preserve_approved_media"();

COMMIT;
