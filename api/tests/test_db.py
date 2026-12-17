from __future__ import annotations

import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing

import pytest

from app.db import MIGRATIONS_DIR, SCHEMA_PATH, apply_migrations, connect, connect_readonly, get_db, init_db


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
    assert health.json()["schema_version"] == "0010_corrige_sigla_semesqv"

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
            "0004_drop_sheet_sync",
            "0005_user_passwords",
            "0006_lgpd_audit",
            "0007_first_access_and_tour",
            "0008_user_welcome_mail",
            "0009_panel_authorization",
            "0010_corrige_sigla_semesqv",
        ]
        has_sheet_sync = connection.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sheet_sync'"
        ).fetchone()
        assert has_sheet_sync is None

        # Views somente leitura funcionam.
        assert connection.execute("SELECT * FROM v_requests_consulta").fetchall() == []
        assert connection.execute("SELECT * FROM v_requests_consulta_sem_pii").fetchall() == []
        assert isinstance(connection.execute("SELECT * FROM v_org_summary").fetchall(), list)

        with pytest.raises(sqlite3.OperationalError):
            connection.execute("INSERT INTO orgs (slug, nome) VALUES ('ro-fail', 'RO Fail')")


def test_panel_authorization_preserves_registered_users_and_retires_legacy_sessions(tmp_path, monkeypatch):
    previous_migrations = tmp_path / "previous"
    previous_migrations.mkdir()
    for migration in MIGRATIONS_DIR.glob("*.sql"):
        if migration.name < "0009_":
            (previous_migrations / migration.name).write_bytes(migration.read_bytes())

    with closing(sqlite3.connect(":memory:")) as db:
        db.row_factory = sqlite3.Row
        db.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        with monkeypatch.context() as previous:
            previous.setattr("app.db.MIGRATIONS_DIR", previous_migrations)
            apply_migrations(db)

        with db:
            db.execute("INSERT INTO users (id, email, password_hash) VALUES (1, 'gestor@prefeitura.rio', 'legado')")
            db.execute("INSERT INTO users (id, email) VALUES (2, 'solicitante@prefeitura.rio')")
            db.execute("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('gestor', 1, 2000000000)")
            db.execute("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('solicitante', 2, 2000000000)")

        assert apply_migrations(db) == ["0009_panel_authorization", "0010_corrige_sigla_semesqv"]
        permissions = db.execute("SELECT id, painel_autorizado FROM users ORDER BY id").fetchall()
        assert [tuple(row) for row in permissions] == [(1, 1), (2, 0)]
        sessions = db.execute("SELECT user_id FROM sessions").fetchall()
        assert [row["user_id"] for row in sessions] == [2]
        assert apply_migrations(db) == []


def test_legacy_db_upgrades_cleanly_and_drops_sheet_sync(tmp_path, monkeypatch):
    db_file = tmp_path / "legacy.sqlite"
    monkeypatch.setenv("CADASTRO_DB", str(db_file))
    from app.config import get_settings

    get_settings.cache_clear()

    # Cria banco legado apenas com schema.sql (contendo tabela sheet_sync populada).
    with closing(sqlite3.connect(db_file)) as legacy:
        legacy.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
        legacy.execute("INSERT INTO orgs (slug, nome, sigla) VALUES ('legado', 'Órgão Legado', 'LEG')")
        legacy.execute("INSERT INTO orgs (id, slug, nome, sigla) VALUES (10, 'semesqv', 'Secretaria de Teste', 'SMESQV')")
        org_id = legacy.execute("SELECT id FROM orgs WHERE slug = 'legado'").fetchone()[0]
        legacy.execute(
            "INSERT INTO sheet_sync (org_id, request_id, action, status) VALUES (?, NULL, 'append', 'pending')",
            (org_id,),
        )
        legacy.commit()

    init_db()

    with closing(connect()) as connection:
        has_sheet_sync = connection.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sheet_sync'"
        ).fetchone()
        assert has_sheet_sync is None
        org = connection.execute("SELECT slug FROM orgs WHERE slug = 'legado'").fetchone()
        assert org is not None
        corrected = connection.execute("SELECT id, slug, nome, sigla FROM orgs WHERE id = 10").fetchone()
        assert tuple(corrected) == (10, "semesqv", "Secretaria de Teste", "SEMESQV")


def test_admin_db_status_endpoint(client):
    response = client.get("/admin/db-status")
    assert response.status_code == 200
    data = response.json()
    assert data["engine"] == "sqlite-wal"
    assert data["schema_version"] == "0010_corrige_sigla_semesqv"
    assert "0004_drop_sheet_sync" in data["migrations_applied"]
    assert data["db_size_bytes"] > 0
    assert data["requests_total"] == 0
    assert "sheet_sync_queue" not in data
