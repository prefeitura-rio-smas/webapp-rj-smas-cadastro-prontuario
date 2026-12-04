from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path

from .config import get_settings
from .forms import seed_smas_professional_types

SCHEMA_PATH = Path(__file__).resolve().parents[2] / "db" / "schema.sql"


def connect(*, check_same_thread: bool = True) -> sqlite3.Connection:
    settings = get_settings()
    db_path = Path(settings.db_path)
    db_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(db_path, timeout=30, check_same_thread=check_same_thread)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA journal_mode=WAL")
    connection.execute("PRAGMA foreign_keys=ON")
    connection.execute("PRAGMA busy_timeout=5000")
    return connection


def get_db() -> Iterator[sqlite3.Connection]:
    # FastAPI can run dependency setup, request handling, and cleanup on different threads.
    connection = connect(check_same_thread=False)
    try:
        yield connection
    finally:
        connection.close()


def init_db() -> None:
    schema = SCHEMA_PATH.read_text(encoding="utf-8")
    with closing(connect()) as connection, connection:
        connection.executescript(schema)
        columns = {row["name"] for row in connection.execute("PRAGMA table_info(requests)")}
        if "tipo_conta" not in columns:
            connection.execute("ALTER TABLE requests ADD COLUMN tipo_conta TEXT")
        session_columns = {row["name"] for row in connection.execute("PRAGMA table_info(sessions)")}
        if "verified" not in session_columns:
            connection.execute("ALTER TABLE sessions ADD COLUMN verified INTEGER NOT NULL DEFAULT 1")
        seed_smas_professional_types(connection)
