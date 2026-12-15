from __future__ import annotations

from contextlib import closing

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("CADASTRO_DB", str(tmp_path / "test.sqlite"))
    monkeypatch.setenv("CADASTRO_NOAUTH", "1")
    monkeypatch.setenv("CADASTRO_DEV_EMAIL", "admin@prefeitura.rio")
    monkeypatch.setenv("CADASTRO_BOOTSTRAP_ADMIN", "admin@prefeitura.rio")
    monkeypatch.setenv("CADASTRO_GOOGLE_CLIENT_ID", "test-client")
    monkeypatch.setenv("CADASTRO_CORS_ORIGINS", "http://localhost:5173")
    monkeypatch.setenv("CADASTRO_RATE_LIMIT_PER_MINUTE", "0")
    monkeypatch.setenv("CADASTRO_WRITE_RATE_LIMIT_PER_MINUTE", "0")

    from app.config import get_settings

    get_settings.cache_clear()

    from app.main import create_app

    with TestClient(create_app()) as test_client:
        yield test_client


@pytest.fixture
def legacy_gestor():
    from app.db import connect

    def seed(email: str, *org_ids: int, painel_autorizado: bool = False) -> int:
        with closing(connect()) as db, db:
            db.execute(
                """INSERT INTO users (email, painel_autorizado) VALUES (?, ?)
                   ON CONFLICT(email) DO UPDATE SET painel_autorizado = excluded.painel_autorizado""",
                (email, int(painel_autorizado)),
            )
            user_id = db.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()["id"]
            db.executemany("INSERT INTO user_orgs (user_id, org_id) VALUES (?, ?)", [(user_id, org_id) for org_id in org_ids])
        return user_id

    return seed
