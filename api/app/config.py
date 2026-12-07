from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache


def _cors_origins() -> tuple[str, ...]:
    raw = os.getenv(
        "CADASTRO_CORS_ORIGINS",
        "http://localhost:5173,https://smas.enzostana.space",
    )
    return tuple(item.strip() for item in raw.split(",") if item.strip())


@dataclass(frozen=True)
class Settings:
    db_path: str
    google_client_id: str
    email_login: bool
    workspace_ticket_secret: str
    cors_origins: tuple[str, ...]
    noauth: bool
    dev_email: str
    bootstrap_admin: str
    allowed_email_domain: str = "prefeitura.rio"
    sheets_enabled: bool = False
    env: str = "development"
    docs_enabled: bool = False
    max_body_bytes: int = 262_144
    session_ttl_seconds: int = 43_200
    rate_limit_per_minute: int = 120
    write_rate_limit_per_minute: int = 30
    smtp_host: str = ""
    smtp_port: int = 25
    smtp_from: str = ""
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_security: str = "auto"
    mail_webhook_url: str = ""
    mail_webhook_secret: str = ""
    sheets_webhook_url: str = ""
    sheets_webhook_secret: str = ""
    web_dist_dir: str = ""
    prefer_ipv4: bool = False


def _int_env(name: str, default: int, *, minimum: int = 0) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    value = int(raw.strip())
    if value < minimum:
        raise ValueError(f"{name} deve ser >= {minimum}")
    return value


def resolve_smtp_security(settings: Settings) -> str:
    mode = settings.smtp_security.strip().lower() or "auto"
    if mode != "auto":
        return mode
    if settings.smtp_port == 465:
        return "ssl"
    if settings.smtp_port == 587 or settings.smtp_user or settings.smtp_host.lower().endswith(("gmail.com", "google.com")):
        return "starttls"
    return "none"


@lru_cache
def get_settings() -> Settings:
    smtp_user = os.getenv("CADASTRO_SMTP_USER", "").strip()
    smtp_from = os.getenv("CADASTRO_SMTP_FROM", "").strip() or smtp_user
    return Settings(
        db_path=os.getenv("CADASTRO_DB", "./data/cadastro.sqlite"),
        google_client_id=os.getenv("CADASTRO_GOOGLE_CLIENT_ID", "").strip(),
        email_login=os.getenv("CADASTRO_EMAIL_LOGIN", "0") == "1",
        workspace_ticket_secret=os.getenv("CADASTRO_WORKSPACE_TICKET_SECRET", "").strip(),
        cors_origins=_cors_origins(),
        noauth=os.getenv("CADASTRO_NOAUTH", "0") == "1",
        dev_email=os.getenv("CADASTRO_DEV_EMAIL", "dev@prefeitura.rio").strip().lower(),
        bootstrap_admin=os.getenv("CADASTRO_BOOTSTRAP_ADMIN", "").strip().lower(),
        sheets_enabled=os.getenv("CADASTRO_SHEETS_ENABLED", "0") == "1",
        env=os.getenv("CADASTRO_ENV", "development").strip().lower(),
        docs_enabled=os.getenv("CADASTRO_DOCS_ENABLED", "0") == "1",
        max_body_bytes=_int_env("CADASTRO_MAX_BODY_BYTES", 262_144, minimum=1024),
        session_ttl_seconds=_int_env("CADASTRO_SESSION_TTL_SECONDS", 43_200, minimum=300),
        rate_limit_per_minute=_int_env("CADASTRO_RATE_LIMIT_PER_MINUTE", 120, minimum=0),
        write_rate_limit_per_minute=_int_env("CADASTRO_WRITE_RATE_LIMIT_PER_MINUTE", 30, minimum=0),
        smtp_host=os.getenv("CADASTRO_SMTP_HOST", "").strip(),
        smtp_port=_int_env("CADASTRO_SMTP_PORT", 25, minimum=1),
        smtp_from=smtp_from,
        smtp_user=smtp_user,
        smtp_password=os.getenv("CADASTRO_SMTP_PASSWORD", "").strip(),
        smtp_security=os.getenv("CADASTRO_SMTP_SECURITY", "auto").strip().lower() or "auto",
        mail_webhook_url=os.getenv("CADASTRO_MAIL_WEBHOOK_URL", "").strip(),
        mail_webhook_secret=os.getenv("CADASTRO_MAIL_WEBHOOK_SECRET", "").strip(),
        sheets_webhook_url=os.getenv("CADASTRO_SHEETS_WEBHOOK_URL", "").strip(),
        sheets_webhook_secret=os.getenv("CADASTRO_SHEETS_WEBHOOK_SECRET", "").strip(),
        web_dist_dir=os.getenv("CADASTRO_WEB_DIST", "").strip(),
        prefer_ipv4=os.getenv("CADASTRO_PREFER_IPV4", "0") == "1",
    )
