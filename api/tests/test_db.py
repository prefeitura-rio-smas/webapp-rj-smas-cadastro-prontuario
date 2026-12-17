from __future__ import annotations

import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from threading import Barrier

import pytest

from app.config import get_settings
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


@pytest.mark.parametrize("version", [8, 9, 10])
def test_restored_database_applies_only_pending_revisions(tmp_path, monkeypatch, version):
    schema = SCHEMA_PATH.read_text(encoding="utf-8")
    db_file = tmp_path / "restored.sqlite"
    monkeypatch.setenv("CADASTRO_DB", str(db_file))
    get_settings.cache_clear()

    if version < 10:
        previous_schema = tmp_path / "previous.sql"
        previous_schema.write_text(schema.split(f"-- migration: {version + 1:04d}_", 1)[0], encoding="utf-8")
        with monkeypatch.context() as previous:
            previous.setattr("app.db.SCHEMA_PATH", previous_schema)
            init_db()
    else:
        init_db()

    with closing(connect()) as db, db:
        previous_history = [tuple(row) for row in db.execute("SELECT * FROM schema_migrations ORDER BY version")]
        assert len(previous_history) == version
        db.execute("INSERT INTO users (id, email, password_hash) VALUES (1, 'gestor@prefeitura.rio', 'legado')")
        db.execute("INSERT INTO users (id, email) VALUES (2, 'solicitante@prefeitura.rio')")
        db.execute("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('gestor', 1, 2000000000)")
        db.execute("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ('solicitante', 2, 2000000000)")
        db.execute(
            "INSERT INTO orgs (slug, nome, sigla) VALUES ('semesqv', 'Secretaria de Teste', ?)",
            ("SMESQV" if version < 10 else "SEMESQV",),
        )

    init_db()
    init_db()

    with closing(connect_readonly()) as db:
        history = [tuple(row) for row in db.execute("SELECT * FROM schema_migrations ORDER BY version")]
        assert history[:version] == previous_history
        assert len(history) == 10
        assert history[-1][0] == "0010_corrige_sigla_semesqv"
        permissions = db.execute("SELECT painel_autorizado FROM users ORDER BY id").fetchall()
        assert [row[0] for row in permissions] == [int(version == 8), 0]
        sessions = db.execute("SELECT user_id FROM sessions ORDER BY user_id").fetchall()
        assert [row[0] for row in sessions] == ([2] if version == 8 else [1, 2])
        assert db.execute("SELECT sigla FROM orgs WHERE slug = 'semesqv'").fetchone()[0] == "SEMESQV"
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []


def test_legacy_db_upgrades_cleanly_and_drops_sheet_sync(tmp_path, monkeypatch):
    db_file = tmp_path / "legacy.sqlite"
    monkeypatch.setenv("CADASTRO_DB", str(db_file))
    get_settings.cache_clear()

    # Cria banco legado apenas com schema.sql (contendo tabela sheet_sync populada).
    with closing(sqlite3.connect(db_file)) as legacy:
        legacy.executescript(SCHEMA_PATH.read_text(encoding="utf-8").partition("-- migration: ")[0])
        legacy.execute("ALTER TABLE requests DROP COLUMN tipo_conta")
        legacy.execute("ALTER TABLE sessions DROP COLUMN verified")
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
        assert "tipo_conta" in {row["name"] for row in connection.execute("PRAGMA table_info(requests)")}
        assert "verified" in {row["name"] for row in connection.execute("PRAGMA table_info(sessions)")}


def test_concurrent_initialization(tmp_path, monkeypatch):
    monkeypatch.setenv("CADASTRO_DB", str(tmp_path / "concurrent.sqlite"))
    get_settings.cache_clear()
    barrier = Barrier(4, timeout=10)

    def initialize():
        barrier.wait()
        init_db()

    with ThreadPoolExecutor(max_workers=4) as executor:
        futures = [executor.submit(initialize) for _ in range(4)]
        for future in futures:
            future.result()

    with closing(connect_readonly()) as db:
        assert db.execute("SELECT COUNT(*) FROM schema_migrations").fetchone()[0] == 10


def test_divergent_checksum_preserves_existing_database(client, tmp_path, monkeypatch):
    schema = SCHEMA_PATH.read_text(encoding="utf-8")
    altered_schema = tmp_path / "altered.sql"
    altered_schema.write_text(schema.replace("SET sigla = 'SEMESQV'", "SET sigla = 'ALTERADA'"), encoding="utf-8")
    monkeypatch.setattr("app.db.SCHEMA_PATH", altered_schema)
    with pytest.raises(RuntimeError, match="Checksum divergente.*0010_corrige_sigla_semesqv"):
        init_db()
    assert client.get("/health").json()["schema_version"] == "0010_corrige_sigla_semesqv"


def test_failed_revision_rolls_back_pending_changes(client, tmp_path, monkeypatch):
    schema = SCHEMA_PATH.read_text(encoding="utf-8")
    broken_schema = tmp_path / "broken.sql"
    broken_schema.write_text(
        schema + "-- migration: 0011_teste\nCREATE TABLE rollback_test (id INTEGER PRIMARY KEY);\n"
        "-- migration: 0012_erro\nINSERT INTO inexistente VALUES (1);\n",
        encoding="utf-8",
    )
    monkeypatch.setattr("app.db.SCHEMA_PATH", broken_schema)
    with pytest.raises(sqlite3.OperationalError, match="no such table: inexistente"):
        init_db()
    with closing(connect_readonly()) as db:
        assert db.execute("SELECT name FROM sqlite_schema WHERE name = 'rollback_test'").fetchone() is None
        assert db.execute("SELECT COUNT(*) FROM schema_migrations").fetchone()[0] == 10


@pytest.mark.parametrize("section", [
    "0010_duplicada\nSELECT 1;\n",
    "0008_fora_de_ordem\nSELECT 1;\n",
    "sem_numero\nSELECT 1;\n",
    "0011_sem_sql",
])
def test_invalid_revision_markers_fail_before_opening_database(tmp_path, monkeypatch, section):
    schema = SCHEMA_PATH.read_text(encoding="utf-8")
    bad_schema = tmp_path / "bad.sql"
    bad_schema.write_text(schema + f"-- migration: {section}", encoding="utf-8")
    monkeypatch.setattr("app.db.SCHEMA_PATH", bad_schema)
    db_file = tmp_path / "untouched.sqlite"
    monkeypatch.setenv("CADASTRO_DB", str(db_file))
    get_settings.cache_clear()
    with pytest.raises(ValueError, match="Revisao"):
        init_db()
    assert not db_file.exists()


def test_admin_db_status_endpoint(client):
    response = client.get("/admin/db-status")
    assert response.status_code == 200
    data = response.json()
    assert data["engine"] == "sqlite-wal"
    assert data["schema_version"] == "0010_corrige_sigla_semesqv"
    assert "0004_drop_sheet_sync" in data["migrations_applied"]
    assert data["db_size_bytes"] > 0
    assert data["requests_total"] == 0
    assert data["requests_by_status"] == {}
    assert "sheet_sync_queue" not in data
