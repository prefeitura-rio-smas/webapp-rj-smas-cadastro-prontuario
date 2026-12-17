from __future__ import annotations

import hashlib
import re
import sqlite3
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path
from time import monotonic, sleep
from urllib.parse import quote

from .config import get_settings
from .forms import seed_smas_professional_types

DB_DIR = Path(__file__).resolve().parents[2] / "db"
SCHEMA_PATH = DB_DIR / "schema.sql"
_BUSY_TIMEOUT_MS = 5000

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
    connection.execute(f"PRAGMA busy_timeout={_BUSY_TIMEOUT_MS}")
    connection.execute("PRAGMA temp_store=MEMORY")
    if readonly:
        connection.execute("PRAGMA query_only=ON")
    else:
        # A troca para WAL em um banco novo pode retornar SQLITE_BUSY sem esperar o busy_timeout.
        deadline = monotonic() + _BUSY_TIMEOUT_MS / 1000
        while True:
            try:
                connection.execute("PRAGMA journal_mode=WAL").fetchone()
                break
            except sqlite3.OperationalError as exc:
                if exc.sqlite_errorcode != sqlite3.SQLITE_BUSY or monotonic() >= deadline:
                    raise
                sleep(0.05)
        connection.execute("PRAGMA synchronous=NORMAL")
    return connection


def connect(*, check_same_thread: bool = True) -> sqlite3.Connection:
    settings = get_settings()
    db_path = Path(settings.db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(db_path, timeout=30, check_same_thread=check_same_thread)
    try:
        return _configure_connection(connection, readonly=False)
    except sqlite3.Error:
        connection.close()
        raise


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


def _read_schema() -> tuple[str, dict[str, str]]:
    sql = SCHEMA_PATH.read_text(encoding="utf-8")
    bootstrap, *sections = re.split(r"^-- migration:[ \t]*([^\n]*)(?:\n|\Z)", sql, flags=re.MULTILINE)
    if not bootstrap.strip() or not sections:
        raise ValueError("schema.sql precisa conter o schema inicial e as revisoes")

    migrations: dict[str, str] = {}
    previous_number = ""
    for version, body in zip(sections[::2], sections[1::2], strict=True):
        if not re.fullmatch(r"[0-9]{4}_[a-z0-9_]+", version) or not body.strip():
            raise ValueError(f"Revisao invalida em schema.sql: {version!r}")
        number = version[:4]
        if number <= previous_number:
            raise ValueError(f"Revisao duplicada ou fora de ordem em schema.sql: {version}")
        migrations[version] = body
        previous_number = number
    return bootstrap, migrations


def _apply_migrations(connection: sqlite3.Connection, migrations: dict[str, str]) -> None:
    connection.execute(_SCHEMA_MIGRATIONS_DDL)

    applied_rows = connection.execute("SELECT version, checksum FROM schema_migrations").fetchall()
    applied = {str(row["version"]): str(row["checksum"]) for row in applied_rows}

    pending: list[tuple[str, str, str]] = []
    for version, sql in migrations.items():
        checksum = hashlib.sha256(sql.encode("utf-8")).hexdigest()
        existing_checksum = applied.get(version)
        if existing_checksum is None:
            pending.append((version, checksum, sql))
        elif existing_checksum != checksum:
            raise RuntimeError(
                f"Checksum divergente para migracao ja aplicada '{version}': "
                f"esperado {existing_checksum[:12]}, encontrado {checksum[:12]}"
            )

    for version, checksum, sql in pending:
        for statement in _split_sql_statements(sql):
            connection.execute(statement)
        connection.execute(
            "INSERT INTO schema_migrations (version, checksum) VALUES (?, ?)",
            (version, checksum),
        )


def init_db() -> None:
    bootstrap, migrations = _read_schema()
    with closing(connect()) as connection, connection:
        connection.execute("BEGIN IMMEDIATE")
        has_migrations_table = (
            connection.execute(
                "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'"
            ).fetchone()
            is not None
        )
        if not has_migrations_table:
            for statement in _split_sql_statements(bootstrap):
                connection.execute(statement)
            columns = {row["name"] for row in connection.execute("PRAGMA table_info(requests)")}
            if "tipo_conta" not in columns:
                connection.execute("ALTER TABLE requests ADD COLUMN tipo_conta TEXT")
            session_columns = {row["name"] for row in connection.execute("PRAGMA table_info(sessions)")}
            if "verified" not in session_columns:
                connection.execute("ALTER TABLE sessions ADD COLUMN verified INTEGER NOT NULL DEFAULT 1")
        _apply_migrations(connection, migrations)
        seed_smas_professional_types(connection)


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
    requests_by_status = {
        str(row["status"]): int(row["total"])
        for row in connection.execute(
            "SELECT status, COUNT(*) AS total FROM requests GROUP BY status"
        ).fetchall()
    }
    requests_total = sum(requests_by_status.values())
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
        "requests_by_status": requests_by_status,
        "mail_queue": mail_queue,
    }
