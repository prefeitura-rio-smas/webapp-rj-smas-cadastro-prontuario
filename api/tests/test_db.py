from __future__ import annotations

import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing

import pytest

from app.db import SCHEMA_PATH, connect, connect_readonly, get_db, init_db


@pytest.mark.usefixtures("client")
def test_request_connection_can_be_used_and_closed_on_another_thread():
    with closing(get_db()) as dependency, ThreadPoolExecutor(max_workers=1) as executor:
        connection = next(dependency)

        def foreign_keys_enabled():
            return connection.execute("PRAGMA foreign_keys").fetchone()[0]

        assert executor.submit(foreign_keys_enabled).result() == 1
        executor.submit(dependency.close).result()

        with pytest.raises(sqlite3.ProgrammingError, match="closed database"):
            connection.execute("SELECT 1")


def test_migrations_apply_and_are_idempotent(client):
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["schema_version"] == "0003_requests_query_indexes"

    # Re-executar init_db() deve ser idempotente e preservar schema_migrations.
    init_db()

    with closing(connect_readonly()) as connection:
        versions = [
            row["version"]
            for row in connection.execute("SELECT version FROM schema_migrations ORDER BY version").fetchall()
        ]
        assert versions == [
            "0001_sheet_sync_queue",
            "0002_readonly_views",
            "0003_requests_query_indexes",
        ]
        # Views somente leitura funcionam.
        assert connection.execute("SELECT * FROM v_requests_consulta").fetchall() == []
        assert connection.execute("SELECT * FROM v_requests_consulta_sem_pii").fetchall() == []
        assert isinstance(connection.execute("SELECT * FROM v_org_summary").fetchall(), list)

        with pytest.raises(sqlite3.OperationalError):
            connection.execute("INSERT INTO orgs (slug, nome) VALUES ('ro-fail', 'RO Fail')")


def test_legacy_db_upgrades_preserving_sheet_sync_rows(tmp_path, monkeypatch):
    db_file = tmp_path / "legacy.sqlite"
    monkeypatch.setenv("CADASTRO_DB", str(db_file))
    from app.config import get_settings

    get_settings.cache_clear()

    # Cria banco legado apenas com schema.sql (sem schema_migrations nem available_at em sheet_sync).
    with closing(sqlite3.connect(db_file)) as legacy:
        legacy.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        legacy.execute("INSERT INTO orgs (slug, nome, sigla) VALUES ('legado', 'Órgão Legado', 'LEG')")
        org_id = legacy.execute("SELECT id FROM orgs WHERE slug = 'legado'").fetchone()[0]
        legacy.execute(
            "INSERT INTO sheet_sync (org_id, request_id, action, status) VALUES (?, NULL, 'append', 'pending')",
            (org_id,),
        )
        legacy.commit()

    init_db()

    with closing(connect()) as connection:
        cols = {row["name"] for row in connection.execute("PRAGMA table_info(sheet_sync)").fetchall()}
        assert {"available_at", "claimed_at"}.issubset(cols)
        rows = connection.execute("SELECT org_id, action, status, available_at FROM sheet_sync").fetchall()
        assert len(rows) == 1
        assert rows[0]["status"] == "pending"
        assert rows[0]["available_at"] == 0


def test_admin_db_status_endpoint(client):
    response = client.get("/admin/db-status")
    assert response.status_code == 200
    data = response.json()
    assert data["engine"] == "sqlite-wal"
    assert data["schema_version"] == "0003_requests_query_indexes"
    assert "0001_sheet_sync_queue" in data["migrations_applied"]
    assert data["db_size_bytes"] > 0
    assert data["requests_total"] == 0
