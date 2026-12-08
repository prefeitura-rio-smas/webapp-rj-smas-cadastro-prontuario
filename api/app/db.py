from __future__ import annotations

import hashlib
import sqlite3
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path
from urllib.parse import quote

from .config import get_settings
from .forms import seed_smas_professional_types

DB_DIR = Path(__file__).resolve().parents[2] / "db"
SCHEMA_PATH = DB_DIR / "schema.sql"
MIGRATIONS_DIR = DB_DIR / "migrations"

_SCHEMA_MIGRATIONS_DDL = """
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  checksum TEXT NOT NULL,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
)
"""


def _configure_connection(connection: sqlite3.Connection, *, readonly: bool = False) -> sqlite3.Connection:
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys=ON")
    connection.execute("PRAGMA busy_timeout=5000")
    connection.execute("PRAGMA temp_store=MEMORY")
    if readonly:
        connection.execute("PRAGMA query_only=ON")
    else:
        connection.execute("PRAGMA journal_mode=WAL")
        connection.execute("PRAGMA synchronous=NORMAL")
    return connection


def connect(*, check_same_thread: bool = True) -> sqlite3.Connection:
    settings = get_settings()
    db_path = Path(settings.db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(db_path, timeout=30, check_same_thread=check_same_thread)
    return _configure_connection(connection, readonly=False)


def connect_readonly(*, check_same_thread: bool = True) -> sqlite3.Connection:
    settings = get_settings()
    db_path = Path(settings.db_path).resolve()
    uri = f"file:{quote(db_path.as_posix())}?mode=ro"
    connection = sqlite3.connect(uri, uri=True, timeout=30, check_same_thread=check_same_thread)
    return _configure_connection(connection, readonly=True)


def get_db() -> Iterator[sqlite3.Connection]:
    # FastAPI can run dependency setup, request handling, and cleanup on different threads.
    connection = connect(check_same_thread=False)
    try:
        yield connection
    finally:
        connection.close()


def _split_sql_statements(sql: str) -> list[str]:
    statements: list[str] = []
    buffer: list[str] = []
    for line in sql.splitlines(keepends=True):
        stripped = line.strip()
        if not buffer and (not stripped or stripped.startswith("--")):
            continue
        buffer.append(line)
        candidate = "".join(buffer)
        if sqlite3.complete_statement(candidate):
            statement = candidate.strip()
            if statement:
                statements.append(statement)
            buffer.clear()
    remainder = "".join(buffer).strip()
    if remainder and not all(
        not part.strip() or part.strip().startswith("--") for part in remainder.splitlines()
    ):
        raise ValueError(f"Instrucao SQL incompleta na migracao: {remainder[:80]}")
    return statements


def apply_migrations(connection: sqlite3.Connection) -> list[str]:
    connection.execute(_SCHEMA_MIGRATIONS_DDL)
    connection.commit()

    applied_rows = connection.execute("SELECT version, checksum FROM schema_migrations").fetchall()
    applied = {str(row["version"]): str(row["checksum"]) for row in applied_rows}

    newly_applied: list[str] = []
    if not MIGRATIONS_DIR.is_dir():
        return newly_applied

    for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
        version = path.stem
        sql = path.read_text(encoding="utf-8")
        checksum = hashlib.sha256(sql.encode("utf-8")).hexdigest()
        existing_checksum = applied.get(version)
        if existing_checksum is not None:
            if existing_checksum != checksum:
                raise RuntimeError(
                    f"Checksum divergente para migracao ja aplicada '{version}': "
                    f"esperado {existing_checksum[:12]}, encontrado {checksum[:12]}"
                )
            continue

        statements = _split_sql_statements(sql)
        with connection:
            connection.execute("BEGIN IMMEDIATE")
            for statement in statements:
                connection.execute(statement)
            connection.execute(
                "INSERT INTO schema_migrations (version, checksum) VALUES (?, ?)",
                (version, checksum),
            )
        newly_applied.append(version)

    return newly_applied


def init_db() -> None:
    with closing(connect()) as connection:
        has_migrations_table = (
            connection.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'"
            ).fetchone()
            is not None
        )
        if not has_migrations_table:
            schema = SCHEMA_PATH.read_text(encoding="utf-8")
            connection.executescript(schema)
            with connection:
                connection.execute("BEGIN IMMEDIATE")
                columns = {row["name"] for row in connection.execute("PRAGMA table_info(requests)")}
                if "tipo_conta" not in columns:
                    connection.execute("ALTER TABLE requests ADD COLUMN tipo_conta TEXT")
                session_columns = {row["name"] for row in connection.execute("PRAGMA table_info(sessions)")}
                if "verified" not in session_columns:
                    connection.execute("ALTER TABLE sessions ADD COLUMN verified INTEGER NOT NULL DEFAULT 1")
        apply_migrations(connection)
        with connection:
            seed_smas_professional_types(connection)
        from .auth import ensure_bootstrap_admin_password

        ensure_bootstrap_admin_password(connection)


def db_health_check() -> str | None:
    with closing(connect_readonly()) as connection:
        connection.execute("SELECT 1").fetchone()
        row = connection.execute(
            "SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1"
        ).fetchone()
        return str(row["version"]) if row else None


def db_status_summary(connection: sqlite3.Connection) -> dict[str, object]:
    settings = get_settings()
    db_path = Path(settings.db_path)
    wal_path = Path(f"{db_path}-wal")

    migrations = [
        str(row["version"])
        for row in connection.execute("SELECT version FROM schema_migrations ORDER BY version").fetchall()
    ]
    requests_total = int(connection.execute("SELECT COUNT(*) AS total FROM requests").fetchone()["total"])
    orgs_total = int(connection.execute("SELECT COUNT(*) AS total FROM orgs WHERE ativo = 1").fetchone()["total"])

    mail_queue = {
        str(row["status"]): int(row["total"])
        for row in connection.execute(
            "SELECT status, COUNT(*) AS total FROM request_completion_mail GROUP BY status"
        ).fetchall()
    }

    return {
        "engine": "sqlite-wal",
        "schema_version": migrations[-1] if migrations else None,
        "migrations_applied": migrations,
        "db_size_bytes": db_path.stat().st_size if db_path.exists() else 0,
        "wal_size_bytes": wal_path.stat().st_size if wal_path.exists() else 0,
        "orgs_ativas": orgs_total,
        "requests_total": requests_total,
        "mail_queue": mail_queue,
    }
