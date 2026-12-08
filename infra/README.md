# Infrastructure

## Staging

From the repository root, copy `infra/.env.staging.example` to `infra/.env.staging`. Set a generated URL-safe database password, a dedicated Firebase project and its credential file, the HTTPS origin of the staging media bucket, and the exact staging client origin. Provision the external bucket and Firebase project in the staging account. The Compose project has its own database volume and binds the API to loopback port 53001 for the staging reverse proxy.

```powershell
$compose = @('compose', '--env-file', 'infra/.env.staging', '-f', 'infra/docker-compose.staging.yml')
docker @compose build api
docker @compose up -d --wait postgres
docker @compose run --rm api pnpm db:migrate
docker @compose up -d api
```

## Backup and restore

Use a PostgreSQL container with local socket access for the specified database role. Store dumps in an access-controlled backup directory. Restore creates a fresh database owned by that role and restores its contents in a single transaction. Provision environment-specific roles and grants separately.

```powershell
$db = docker @compose ps -q postgres
./infra/scripts/backup_db.ps1 $db signbridge_staging signbridge_staging ./staging.dump
./infra/scripts/restore_db.ps1 $db signbridge_restore_check signbridge_staging ./staging.dump
```

## Gate 2 and local restore drill

Use the repository Node and pnpm versions, Docker and Python 3.11 with `ml-studio/requirements.txt` installed. Run `./infra/scripts/ci_verify.ps1` for the full gate or `./infra/scripts/restore_drill.ps1` for the database drill after installing workspace dependencies. On Linux, use `python infra/scripts/database_gate.py gate` or `drill`.

Each run starts a disposable PostgreSQL 16 container on a randomly assigned loopback port, applies migrations and seeds synthetic records. The drill writes progress and an attempt over HTTP, adds a CMS asset, restores the dump into a second database, and compares every row of five populated tables before and after replaying the offline request. The local verifier supplies a test identity. The HTTP handlers, authorization lookup and database transactions run normally.
