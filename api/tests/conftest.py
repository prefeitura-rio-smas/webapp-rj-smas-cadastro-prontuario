from __future__ import annotations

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
