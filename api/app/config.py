from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache


def _cors_origins() -> tuple[str, ...]:
    raw = os.getenv(
        "CADASTRO_CORS_ORIGINS",
        "http://localhost:5173,"
        "https://cadastro-prontuariosocial.web.app,"
        "https://cadastro-prontuariosocial-staging.web.app",
    )
    return tuple(item.strip() for item in raw.split(",") if item.strip())


@dataclass(frozen=True)
class Settings:
    db_path: str
    firebase_project: str
    cors_origins: tuple[str, ...]
    noauth: bool
    dev_email: str
    bootstrap_admin: str
    allowed_email_domain: str = "prefeitura.rio"
    sheets_enabled: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings(
        db_path=os.getenv("CADASTRO_DB", "./data/cadastro.sqlite"),
        firebase_project=os.getenv("CADASTRO_FIREBASE_PROJECT", "cadastro-prontuario-smas"),
        cors_origins=_cors_origins(),
        noauth=os.getenv("CADASTRO_NOAUTH", "0") == "1",
        dev_email=os.getenv("CADASTRO_DEV_EMAIL", "dev@prefeitura.rio").strip().lower(),
        bootstrap_admin=os.getenv("CADASTRO_BOOTSTRAP_ADMIN", "").strip().lower(),
        sheets_enabled=os.getenv("CADASTRO_SHEETS_ENABLED", "0") == "1",
    )
