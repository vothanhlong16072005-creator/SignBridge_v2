# SignBridge v2 — Deployment & Rollback Runbook (Wave 4)

## 1. Pre-Deploy Checks
1. Verify health endpoints on target API before traffic shift:
   - `GET /api/v1/healthz` -> HTTP `200` (`status: "ok"`)
   - `GET /api/v1/readyz` -> HTTP `200` (`database: "ok"`)
2. Verify `apps/ai-service` `/healthz` returns HTTP `200` with `asl-practice-popsign-1` and `asl-fs-en-v1` integrity hashes checked at startup.
3. Take a PostgreSQL custom-format snapshot prior to running migrations:
   ```bash
   pg_dump -U "$PGUSER" -Fc -d "$PGDATABASE" > "pre_deploy_$(date -u +%Y%m%dT%H%M%SZ).dump"
   ```

## 2. Database Migration Rollback
- Migrations in `apps/api/prisma/migrations/` are additive-first (`rooms`, `room_members`, `pack_snapshots`, etc.).
- If a bad API release must be rolled back **without** data loss:
  1. Route ingress back to the previous API container image tag (keep new nullable/additive tables untouched when backward compatible).
  2. If schema restore is required, stop write traffic (`api` scaled to 0), create a fresh target database, restore the pre-deploy `.dump` with `pg_restore --exit-on-error --single-transaction --no-owner --no-acl -d <target_db>`, swap `DATABASE_URL`, and verify via `infra/scripts/database_gate.py`.

## 3. Model Rollback (Practice / Reverse / Fingerspelling)
1. **Practice / Offline Packs:** Re-publish previous pack snapshot revision or revert `minimum_model_version` in lesson revisions; clients verify SHA-256 and atomic-swap cleanly only after checksum verification.
2. **Reverse Search (`asl-practice-popsign-1`) & Fingerspelling (`asl-fs-en-v1`):**
   - Models run server-side behind `apps/ai-service`. Roll back container image tag for `ai-service` and restore `MODEL_ARTIFACT_ROOT` to previous release artifact tag.
   - To disable `reverse-search` or `fingerspelling` immediately during an incident without breaking Dictionary or Studio editing, temporarily stop routing or leave `AI_SERVICE_URL` unreachable (`apps/api` degrades safely to HTTP `503 AI_UNAVAILABLE`; Studio compose degrades to HTTP `200 status: "fallback"` keeping user tokens).

## 4. Live Room & TURN Emergency Disable
1. Rotate `TURN_SHARED_SECRET` simultaneously in `coturn` and `apps/api` env, or clear `TURN_URLS` to fall back to STUN-only during relay abuse.
2. Restarting `apps/api` safely invalidates all in-memory single-use `signaling_ticket` tokens and closes active WebSocket signaling channels while database room state remains consistent (`expires_at` 30-min TTL + `purgeExpired`).

