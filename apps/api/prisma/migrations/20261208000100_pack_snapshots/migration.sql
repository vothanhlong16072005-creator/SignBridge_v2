ALTER TABLE "model_versions" ADD COLUMN "runtime_bundle" JSONB;
ALTER TABLE "pack_revisions" ADD COLUMN "manifest_snapshot" JSONB;
