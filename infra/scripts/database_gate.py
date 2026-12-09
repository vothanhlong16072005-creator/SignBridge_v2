"""PostgreSQL backup, isolated restore drill, and Agent A verification."""
import argparse
from contextlib import contextmanager
import hashlib
import importlib.util
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
import venv
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[2]
TABLES = ("attempts", "review_state", "xp_events", "user_lesson_progress", "media_assets")


def run(*args, **options):
    return subprocess.run(args, cwd=ROOT, check=True, **options)


def pg(container, *args, **options):
    return run("docker", "exec", "-i", container, *args, **options)


def backup(container, database, user, path):
    with path.open("xb") as stream:
        try:
            pg(container, "pg_dump", "-U", user, "-Fc", "-d", database, stdout=stream)
        except BaseException:
            stream.close()
            path.unlink()
            raise


def restore(container, database, user, path):
    # createdb refuses an existing target. A failed restore leaves an empty database.
    with path.open("rb") as stream:
        pg(container, "createdb", "-U", user, "--template=template0", "--", database)
        pg(container, "pg_restore", "-U", user, "--exit-on-error", "--single-transaction",
           "--no-owner", "--no-acl", "-d", database, stdin=stream)


@contextmanager
def temporary_postgres():
    name = "signbridge-drill-" + uuid4().hex
    password = secrets.token_urlsafe(24)
    run("docker", "run", "--detach", "--rm", "--name", name, "-p", "127.0.0.1::5432",
        "-e", "POSTGRES_PASSWORD", "postgres:16-alpine",
        env={**os.environ, "POSTGRES_PASSWORD": password}, stdout=subprocess.DEVNULL)
    try:
        for _ in range(90):
            ready = subprocess.run(["docker", "exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            if ready.returncode == 0:
                break
            time.sleep(1)
        else:
            raise RuntimeError("Temporary PostgreSQL startup timed out")
        host = run("docker", "port", name, "5432/tcp", capture_output=True, text=True).stdout.strip()
        yield name, f"postgresql://postgres:{password}@{host}/"
    finally:
        run("docker", "stop", name, stdout=subprocess.DEVNULL)


def table_fingerprints(container, database):
    result = {}
    for table in TABLES:
        # Sort by the full row so duplicate rows remain part of the fingerprint.
        query = f'SELECT row FROM (SELECT to_jsonb(t)::text AS row FROM {table} t) s ORDER BY row COLLATE "C"'
        rows = pg(container, "psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-U", "postgres",
                  "-d", database, "-c", query, capture_output=True).stdout
        if not rows.strip():
            raise RuntimeError("Restore fixture missing rows in " + table)
        result[table] = hashlib.sha256(rows).digest()
    return result


def verify_ai(temporary):
    python = sys.executable
    if any(importlib.util.find_spec(name) is None for name in ("fastapi", "httpx", "uvicorn", "pydantic_core")):
        # Clean Gate 2 runners only preinstall the ML dependencies. Isolate the additional service packages.
        directory = Path(temporary) / "inference-venv"
        venv.EnvBuilder(with_pip=True, system_site_packages=True).create(directory)
        python = str(directory / ("Scripts/python.exe" if os.name == "nt" else "bin/python"))
        run(python, "-m", "pip", "install", "--disable-pip-version-check", "-r", "apps/ai-service/requirements.txt")
    run(python, "-m", "pytest", "apps/ai-service/tests")


def verify(gate):
    pnpm = shutil.which("pnpm")
    if not pnpm:
        raise RuntimeError("pnpm is required")
    if gate:
        run(pnpm, "install", "--frozen-lockfile", env={**os.environ, "CI": "true"})
    run(pnpm, "--filter", "@signbridge/api...", "build")
    with temporary_postgres() as (container, base), TemporaryDirectory() as temporary:
        pg(container, "createdb", "-U", "postgres", "drill_source")
        source = {**os.environ, "DATABASE_URL": base + "drill_source", "TEST_DATABASE_URL": base + "drill_source"}
        api = [pnpm, "--filter", "./apps/api"]
        run(*api, "db:migrate", env=source)
        run(*api, "db:seed", env=source)
        if gate:
            run(*api, "typecheck", env=source)
            run(*api, "test", env=source)
            run(sys.executable, "-m", "pytest", "ml-studio/tests")
            verify_ai(temporary)
            run(sys.executable, "ml-studio/evaluate_parity.py")
            run(pnpm, "--filter", "@signbridge/landmark-core...", "build")
            run("node", "ml-studio/verify_web_fixture.mjs")
        fixture = ["node", "infra/scripts/restore_fixture.mjs"]
        run(*fixture, "populate", env=source)
        original = table_fingerprints(container, "drill_source")
        archive = Path(temporary) / "source.dump"
        backup(container, "drill_source", "postgres", archive)
        restore(container, "drill_restored", "postgres", archive)
        if original != table_fingerprints(container, "drill_restored"):
            raise RuntimeError("Restored table contents differ")
        run(*fixture, "replay", env={**source, "DATABASE_URL": base + "drill_restored"})
        if original != table_fingerprints(container, "drill_restored"):
            raise RuntimeError("Offline retry changed restored rows")
        print("Restore verified: five populated tables match before and after HTTP 200 retry.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="operation", required=True)
    for name in ("backup", "restore"):
        command = commands.add_parser(name)
        command.add_argument("container")
        command.add_argument("database")
        command.add_argument("user")
        command.add_argument("path", type=Path)
    commands.add_parser("gate")
    commands.add_parser("drill")
    args = parser.parse_args()
    if args.operation in ("drill", "gate"):
        verify(args.operation == "gate")
    else:
        operation = backup if args.operation == "backup" else restore
        operation(args.container, args.database, args.user, args.path)


if __name__ == "__main__":
    main()
