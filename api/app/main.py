from __future__ import annotations

import asyncio
import logging
import math
import threading
import time
from collections import deque
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any
from urllib.parse import urlparse

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import get_settings, resolve_smtp_security
from .completion_mail import run_completion_mail
from .db import db_health_check, init_db
from .routers import admin, auth_routes, catalog, forms, me, requests
from .web_static import mount_web_app

logger = logging.getLogger(__name__)

_WRITE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
_TRUSTED_PROXIES = frozenset({"127.0.0.1", "::1"})
_WINDOW_SECONDS = 60.0
_MAX_RATE_LIMIT_KEYS = 10_000


class _PayloadTooLargeError(Exception):
    pass


class _MaxBodySizeMiddleware:
    """Rejects HTTP requests whose body exceeds max_bytes (both Content-Length and chunked)."""

    def __init__(self, app: Any, *, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        for key, value in scope.get("headers", ()):
            if key.lower() == b"content-length":
                try:
                    if int(value.decode("ascii")) > self.max_bytes:
                        response = JSONResponse(
                            status_code=413,
                            content={"detail": "payload excede o tamanho maximo permitido"},
                        )
                        await response(scope, receive, send)
                        return
                except ValueError:
                    response = JSONResponse(
                        status_code=400,
                        content={"detail": "cabecalho Content-Length invalido"},
                    )
                    await response(scope, receive, send)
                    return

        received_bytes = 0

        async def limited_receive() -> dict[str, Any]:
            nonlocal received_bytes
            message = await receive()
            if message["type"] == "http.request":
                received_bytes += len(message.get("body", b""))
                if received_bytes > self.max_bytes:
                    raise _PayloadTooLargeError
            return message

        response_started = False

        async def tracked_send(message: dict[str, Any]) -> None:
            nonlocal response_started
            if message["type"] == "http.response.start":
                response_started = True
            await send(message)

        try:
            await self.app(scope, limited_receive, tracked_send)
        except _PayloadTooLargeError:
            if not response_started:
                response = JSONResponse(
                    status_code=413,
                    content={"detail": "payload excede o tamanho maximo permitido"},
                )
                await response(scope, receive, send)


class _RateLimitMiddleware:
    """In-memory sliding-window rate limiter with bounded key cardinality."""

    def __init__(self, app: Any, *, limit_per_minute: int, write_limit_per_minute: int) -> None:
        self.app = app
        self.limit_per_minute = limit_per_minute
        self.write_limit_per_minute = write_limit_per_minute
        self._lock = threading.Lock()
        self._buckets: dict[tuple[str, str], deque[float]] = {}

    @staticmethod
    def _client_ip(scope: dict[str, Any]) -> str:
        client = scope.get("client")
        peer = client[0] if client else "unknown"
        if peer in _TRUSTED_PROXIES:
            forwarded_for = ""
            for key, value in scope.get("headers", ()):
                header = key.lower()
                if header == b"cf-connecting-ip":
                    cf_ip = value.decode("latin-1").strip()
                    if cf_ip:
                        return cf_ip
                elif header == b"x-forwarded-for":
                    forwarded_for = value.decode("latin-1")
            if forwarded_for:
                parts = [item.strip() for item in forwarded_for.split(",") if item.strip()]
                if parts:
                    return parts[-1]
        return peer

    def _check_bucket(self, key: tuple[str, str], limit: int, now: float) -> int | None:
        if limit <= 0:
            return None
        cutoff = now - _WINDOW_SECONDS
        bucket = self._buckets.get(key)
        if bucket is None:
            if len(self._buckets) >= _MAX_RATE_LIMIT_KEYS:
                expired = [k for k, q in self._buckets.items() if not q or q[-1] <= cutoff]
                for k in expired:
                    del self._buckets[k]
                if len(self._buckets) >= _MAX_RATE_LIMIT_KEYS:
                    self._buckets.clear()
            bucket = deque()
            self._buckets[key] = bucket

        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

        if len(bucket) >= limit:
            retry_after = max(1, math.ceil(_WINDOW_SECONDS - (now - bucket[0])))
            return retry_after

        bucket.append(now)
        return None

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        method = scope.get("method", "GET").upper()
        if method == "OPTIONS":
            await self.app(scope, receive, send)
            return

        ip = self._client_ip(scope)
        now = time.monotonic()
        retry_after: int | None = None

        with self._lock:
            retry_after = self._check_bucket((ip, "all"), self.limit_per_minute, now)
            if retry_after is None and method in _WRITE_METHODS:
                retry_after = self._check_bucket((ip, "write"), self.write_limit_per_minute, now)

        if retry_after is not None:
            response = JSONResponse(
                status_code=429,
                content={"detail": "muitas requisicoes; tente novamente em instantes"},
                headers={"Retry-After": str(retry_after)},
            )
            await response(scope, receive, send)
            return

        await self.app(scope, receive, send)


class _SecurityHeadersMiddleware:
    """Adds baseline security and no-store caching headers to API responses."""

    def __init__(self, app: Any, *, docs_enabled: bool) -> None:
        self.app = app
        self.docs_enabled = docs_enabled

    async def __call__(self, scope: dict[str, Any], receive: Any, send: Any) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "")
        is_docs = self.docs_enabled and path in {"/docs", "/redoc", "/openapi.json"}
        is_health = path == "/health"

        async def send_with_headers(message: dict[str, Any]) -> None:
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", ()))
                existing = {k.lower() for k, _ in headers}

                defaults: list[tuple[bytes, bytes]] = [
                    (b"x-content-type-options", b"nosniff"),
                    (b"x-frame-options", b"DENY"),
                    (b"referrer-policy", b"strict-origin-when-cross-origin"),
                    (b"permissions-policy", b"geolocation=(), microphone=(), camera=()"),
                ]
                if not is_docs:
                    defaults.append((b"content-security-policy", b"default-src 'none'; frame-ancestors 'none'"))
                if not is_health:
                    defaults.append((b"cache-control", b"no-store"))
                    defaults.append((b"pragma", b"no-cache"))

                for header_key, header_val in defaults:
                    if header_key not in existing:
                        headers.append((header_key, header_val))
                message["headers"] = headers
            await send(message)

        await self.app(scope, receive, send_with_headers)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    init_db()
    settings = get_settings()
    if not settings.smtp_host and not settings.mail_webhook_url:
        yield
        return
    stop = asyncio.Event()
    worker = asyncio.create_task(run_completion_mail(settings, stop))
    try:
        yield
    finally:
        stop.set()
        await worker


def _validate_security_settings() -> None:
    settings = get_settings()
    is_production = settings.env in {"prod", "production"}
    if settings.smtp_security not in {"auto", "starttls", "ssl", "none"}:
        raise RuntimeError("CADASTRO_SMTP_SECURITY deve ser auto, starttls, ssl ou none")
    if bool(settings.smtp_user) != bool(settings.smtp_password):
        raise RuntimeError("Configure CADASTRO_SMTP_USER e CADASTRO_SMTP_PASSWORD em conjunto")
    if settings.smtp_user and not settings.smtp_host:
        raise RuntimeError("Configure CADASTRO_SMTP_HOST para usar autenticacao SMTP")
    if bool(settings.smtp_host) != bool(settings.smtp_from):
        raise RuntimeError("Configure CADASTRO_SMTP_HOST e CADASTRO_SMTP_FROM em conjunto")
    if (
        settings.smtp_user
        and resolve_smtp_security(settings) == "none"
        and settings.smtp_host not in {"127.0.0.1", "localhost", "::1"}
    ):
        raise RuntimeError("Autenticacao SMTP externa exige TLS (starttls ou ssl)")
    if bool(settings.mail_webhook_url) != bool(settings.mail_webhook_secret):
        raise RuntimeError("Configure CADASTRO_MAIL_WEBHOOK_URL e CADASTRO_MAIL_WEBHOOK_SECRET em conjunto")
    if settings.mail_webhook_url and not (
        settings.mail_webhook_url.startswith("https://")
        or (
            not is_production
            and settings.mail_webhook_url.startswith(("http://127.0.0.1", "http://localhost"))
        )
    ):
        raise RuntimeError("CADASTRO_MAIL_WEBHOOK_URL deve usar HTTPS")
    if is_production and settings.email_login:
        raise RuntimeError("CADASTRO_EMAIL_LOGIN=1 nao e permitido em producao")
    if settings.noauth:
        if is_production:
            raise RuntimeError("CADASTRO_NOAUTH=1 nao e permitido em producao")
        logger.warning("CADASTRO_NOAUTH=1 ativo; autenticacao desabilitada (somente dev/testes)")
    elif not settings.google_client_id and not settings.email_login:
        raise RuntimeError(
            "CADASTRO_GOOGLE_CLIENT_ID ou CADASTRO_EMAIL_LOGIN=1 obrigatorio"
        )
    if is_production:
        if not settings.cors_origins:
            raise RuntimeError("CADASTRO_CORS_ORIGINS obrigatorio em producao")
        for origin in settings.cors_origins:
            parsed = urlparse(origin)
            host = (parsed.hostname or "").lower()
            if parsed.scheme != "https" or not host or host in {"localhost", "127.0.0.1", "::1", "smas.enzostana.space"}:
                raise RuntimeError(
                    "CADASTRO_CORS_ORIGINS em producao exige origens HTTPS proprias (sem localhost ou staging)"
                )


def create_app() -> FastAPI:
    settings = get_settings()
    _validate_security_settings()

    app = FastAPI(
        title="Cadastro Prontuário Social API",
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if settings.docs_enabled else None,
        redoc_url="/redoc" if settings.docs_enabled else None,
        openapi_url="/openapi.json" if settings.docs_enabled else None,
    )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
        # Remove raw input values from 422 responses so PII (CPF, phone, email) is never echoed.
        sanitized = [
            {
                "type": err.get("type", "value_error"),
                "loc": list(err.get("loc", ())),
                "msg": err.get("msg", "Valor inválido."),
            }
            for err in exc.errors()
        ]
        return JSONResponse(status_code=422, content={"detail": sanitized})

    app.add_middleware(_MaxBodySizeMiddleware, max_bytes=settings.max_body_bytes)
    if settings.rate_limit_per_minute > 0 or settings.write_rate_limit_per_minute > 0:
        app.add_middleware(
            _RateLimitMiddleware,
            limit_per_minute=settings.rate_limit_per_minute,
            write_limit_per_minute=settings.write_rate_limit_per_minute,
        )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )
    app.add_middleware(_SecurityHeadersMiddleware, docs_enabled=settings.docs_enabled)

    app.include_router(auth_routes.router)
    app.include_router(me.router)
    app.include_router(catalog.router)
    app.include_router(requests.router)
    app.include_router(admin.router)
    app.include_router(forms.router)

    @app.get("/health", tags=["health"])
    def health() -> JSONResponse:
        try:
            schema_version = db_health_check()
        except Exception:
            return JSONResponse(
                status_code=503,
                content={"status": "error", "app": "cadastro-prontuario-api", "detail": "database_unavailable"},
            )
        return JSONResponse(
            status_code=200,
            content={
                "status": "ok",
                "app": "cadastro-prontuario-api",
                "version": "0.1.0",
                "schema_version": schema_version,
            },
        )

    if settings.web_dist:
        return mount_web_app(app, settings.web_dist)
    return app


app = create_app()
