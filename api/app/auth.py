from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import re
import secrets
import sqlite3
import threading
import time
from typing import Any

import requests
from fastapi import Depends, Header, HTTPException
from google.auth.transport import requests as grequests
from google.oauth2 import id_token

from .config import get_settings
from .db import get_db
from .schemas import Profile

logger = logging.getLogger(__name__)

_JWT_RE = re.compile(r"^[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}$")
_MAX_TOKEN_LENGTH = 4096
_MAX_AGE_RE = re.compile(r"max-age=(\d+)", re.IGNORECASE)
_CERT_FETCH_TIMEOUT_SECONDS = 5
_MIN_CERT_TTL_SECONDS = 60
_MAX_CERT_TTL_SECONDS = 3600
_DEFAULT_CERT_TTL_SECONDS = 300
_SCRYPT_N = 16_384
_SCRYPT_R = 8
_SCRYPT_P = 1
_SCRYPT_DKLEN = 32


def validate_strong_password(password: str) -> None:
    if (
        len(password) < 8
        or not re.search(r"[A-Z]", password)
        or not re.search(r"[a-z]", password)
        or not re.search(r"[0-9]", password)
        or not re.search(r"[^A-Za-z0-9]", password)
    ):
        raise HTTPException(
            status_code=400,
            detail="a senha deve ter pelo menos 8 caracteres, incluindo maiuscula, minuscula, numero e caractere especial",
        )


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=_SCRYPT_N,
        r=_SCRYPT_R,
        p=_SCRYPT_P,
        dklen=_SCRYPT_DKLEN,
    )
    salt_b64 = base64.urlsafe_b64encode(salt).decode("ascii")
    hash_b64 = base64.urlsafe_b64encode(derived).decode("ascii")
    return f"scrypt${_SCRYPT_N}${_SCRYPT_R}${_SCRYPT_P}${salt_b64}${hash_b64}"


def verify_password(password: str, stored_hash: str | None) -> bool:
    if not stored_hash:
        hashlib.scrypt(password.encode("utf-8"), salt=b"0" * 16, n=_SCRYPT_N, r=_SCRYPT_R, p=_SCRYPT_P, dklen=_SCRYPT_DKLEN)
        return False
    parts = stored_hash.split("$")
    if len(parts) != 6 or parts[0] != "scrypt":
        return False
    try:
        n, r, p = int(parts[1]), int(parts[2]), int(parts[3])
        salt = base64.urlsafe_b64decode(parts[4].encode("ascii"))
        expected = base64.urlsafe_b64decode(parts[5].encode("ascii"))
    except (ValueError, TypeError):
        return False
    derived = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=n, r=r, p=p, dklen=len(expected))
    return hmac.compare_digest(derived, expected)


def ensure_bootstrap_admin_password(connection: sqlite3.Connection) -> None:
    settings = get_settings()
    if not settings.bootstrap_admin or not settings.bootstrap_admin_password:
        return
    email = settings.bootstrap_admin.strip().lower()
    with connection:
        connection.execute(
            "INSERT INTO users (email, nome, role, ativo) VALUES (?, 'Master', 'admin', 1) ON CONFLICT(email) DO NOTHING",
            (email,),
        )
        row = connection.execute(
            "SELECT id, role, password_hash FROM users WHERE email = ?", (email,)
        ).fetchone()
        if row is None:
            return
        if row["role"] != "admin":
            connection.execute("UPDATE users SET role = 'admin', ativo = 1 WHERE id = ?", (row["id"],))
        if not row["password_hash"]:
            connection.execute(
                "UPDATE users SET password_hash = ? WHERE id = ?",
                (hash_password(settings.bootstrap_admin_password), row["id"]),
            )


class _CachedGoogleRequest(grequests.Request):
    """Thread-safe HTTP transport for google-auth with Cache-Control TTL caching."""

    def __init__(self, session: requests.Session | None = None) -> None:
        super().__init__(session=session or requests.Session())
        self._cache_lock = threading.Lock()
        self._cache: dict[str, tuple[float, Any]] = {}

    @staticmethod
    def _ttl_from_headers(headers: Any) -> int:
        cache_control = ""
        if headers:
            cache_control = str(headers.get("cache-control") or headers.get("Cache-Control") or "")
        match = _MAX_AGE_RE.search(cache_control)
        if not match:
            return _DEFAULT_CERT_TTL_SECONDS
        parsed = int(match.group(1))
        return max(_MIN_CERT_TTL_SECONDS, min(parsed, _MAX_CERT_TTL_SECONDS))

    def clear_cache(self) -> None:
        with self._cache_lock:
            self._cache.clear()

    def __call__(
        self,
        url: str,
        method: str = "GET",
        body: Any = None,
        headers: Any = None,
        timeout: int | float | None = _CERT_FETCH_TIMEOUT_SECONDS,
        **kwargs: Any,
    ) -> Any:
        effective_timeout = _CERT_FETCH_TIMEOUT_SECONDS if timeout is None else timeout
        if method.upper() != "GET" or body is not None:
            return super().__call__(
                url, method=method, body=body, headers=headers, timeout=effective_timeout, **kwargs
            )

        now = time.monotonic()
        with self._cache_lock:
            cached = self._cache.get(url)
            if cached is not None and cached[0] > now:
                return cached[1]

        response = super().__call__(
            url, method=method, body=body, headers=headers, timeout=effective_timeout, **kwargs
        )
        if getattr(response, "status", None) == 200:
            ttl = self._ttl_from_headers(getattr(response, "headers", None))
            with self._cache_lock:
                self._cache[url] = (time.monotonic() + ttl, response)
        return response


_GOOGLE_REQUEST = _CachedGoogleRequest()


def _validate_email(email_raw: Any) -> str:
    email = (email_raw or "").strip().lower() if isinstance(email_raw, str) else ""
    if not email or email.count("@") != 1:
        raise HTTPException(status_code=401, detail="token sem email")
    local_part, domain = email.split("@", 1)
    if not local_part or domain != get_settings().allowed_email_domain:
        raise HTTPException(status_code=403, detail="dominio nao autorizado")
    return email


def verify_google_credential(credential: str) -> dict[str, Any]:
    """Valida o ID token do Google Identity Services (One Tap / botão)."""
    settings = get_settings()
    if not settings.google_client_id:
        raise HTTPException(status_code=500, detail="autenticacao nao configurada")
    if len(credential) > _MAX_TOKEN_LENGTH or not _JWT_RE.fullmatch(credential):
        raise HTTPException(status_code=401, detail="token invalido")
    try:
        info = id_token.verify_oauth2_token(
            credential, _GOOGLE_REQUEST, settings.google_client_id, clock_skew_in_seconds=60,
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=401, detail="token invalido") from exc
    if not info.get("email_verified"):
        raise HTTPException(status_code=403, detail="email nao verificado")
    hosted_domain = (info.get("hd") or "").strip().lower() if isinstance(info.get("hd"), str) else ""
    if hosted_domain != settings.allowed_email_domain:
        raise HTTPException(status_code=403, detail="dominio nao autorizado")
    info["email"] = _validate_email(info.get("email"))
    return info


def verify_workspace_ticket(ticket: str) -> dict[str, Any]:
    """Valida ticket curto assinado com HMAC-SHA256 pela ponte Apps Script no Workspace."""
    settings = get_settings()
    if not settings.workspace_ticket_secret:
        raise HTTPException(status_code=404, detail="ticket workspace desabilitado")
    if len(ticket) > _MAX_TOKEN_LENGTH or ticket.count(".") != 1:
        raise HTTPException(status_code=401, detail="ticket invalido")
    payload_b64, sig_b64 = ticket.split(".", 1)
    expected = (
        base64.urlsafe_b64encode(
            hmac.new(
                settings.workspace_ticket_secret.encode("utf-8"),
                payload_b64.encode("ascii"),
                hashlib.sha256,
            ).digest()
        )
        .rstrip(b"=")
        .decode("ascii")
    )
    if not hmac.compare_digest(sig_b64.rstrip("="), expected):
        raise HTTPException(status_code=401, detail="ticket invalido")
    try:
        padded = payload_b64 + "=" * ((4 - len(payload_b64) % 4) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=401, detail="ticket invalido") from exc
    if not isinstance(payload, dict):
        raise HTTPException(status_code=401, detail="ticket invalido")
    exp = payload.get("exp")
    now = int(time.time())
    if not isinstance(exp, int) or isinstance(exp, bool) or exp < now or exp > now + 300:
        raise HTTPException(status_code=401, detail="ticket expirado")
    email = _validate_email(payload.get("email"))
    name = payload.get("name") if isinstance(payload.get("name"), str) else None
    return {"email": email, "name": name}


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(
    connection: sqlite3.Connection, user_id: int, *, verified: bool = True,
) -> tuple[str, int]:
    ttl = get_settings().session_ttl_seconds
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    with connection:
        connection.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
        connection.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at, verified) VALUES (?, ?, ?, ?)",
            (_hash_token(token), user_id, now + ttl, int(verified)),
        )
    return token, ttl


def revoke_session(connection: sqlite3.Connection, authorization: str) -> None:
    token = authorization[7:].strip() if authorization.startswith("Bearer ") else ""
    if token:
        with connection:
            connection.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash_token(token),))


def _session_user(connection: sqlite3.Connection, authorization: str) -> tuple[sqlite3.Row, bool]:
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="sem token")
    token = authorization[7:].strip()
    if not token:
        raise HTTPException(status_code=401, detail="token vazio")
    if len(token) > _MAX_TOKEN_LENGTH:
        raise HTTPException(status_code=401, detail="token invalido")
    row = connection.execute(
        """
        SELECT u.*, s.verified AS session_verified FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at >= ?
        """,
        (_hash_token(token), int(time.time())),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=401, detail="sessao invalida ou expirada")
    return row, bool(row["session_verified"])


def _ensure_user(connection: sqlite3.Connection, email: str, name: str | None) -> sqlite3.Row:
    settings = get_settings()
    row = connection.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()

    if row is not None:
        is_bootstrap = bool(settings.bootstrap_admin) and email == settings.bootstrap_admin
        if is_bootstrap and row["role"] != "admin":
            with connection:
                connection.execute("UPDATE users SET role = 'admin' WHERE id = ?", (row["id"],))
            row = connection.execute("SELECT * FROM users WHERE id = ?", (row["id"],)).fetchone()
        return row

    role = "admin" if settings.bootstrap_admin and email == settings.bootstrap_admin else "preenchedor"
    with connection:
        connection.execute(
            "INSERT INTO users (email, nome, role) VALUES (?, ?, ?) ON CONFLICT(email) DO NOTHING",
            (email, name, role),
        )

    row = connection.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if row is None:
        raise HTTPException(status_code=500, detail="falha ao provisionar usuario")
    return row


def effective_profile(db_role: str, *, administrates: bool, manages: bool) -> Profile:
    if db_role == "admin":
        return "master"
    if administrates:
        return "admin_orgao"
    return "gestor" if manages else "preenchedor"


def _active_memberships(connection: sqlite3.Connection, user_id: int) -> list[sqlite3.Row]:
    return connection.execute(
        """
        SELECT o.id, o.slug, o.nome, uo.papel
        FROM user_orgs uo
        JOIN orgs o ON o.id = uo.org_id
        WHERE uo.user_id = ? AND uo.ativo = 1 AND o.ativo = 1
        UNION ALL
        SELECT o.id, o.slug, o.nome, 'admin_orgao' AS papel
        FROM org_admins a JOIN orgs o ON o.id = a.org_id
        WHERE a.user_id = ? AND o.ativo = 1
        ORDER BY nome, id
        """,
        (user_id, user_id),
    ).fetchall()


def google_panel_user(connection: sqlite3.Connection, email: str, name: str | None) -> sqlite3.Row:
    user = connection.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if user is not None and not user["ativo"]:
        raise HTTPException(status_code=403, detail="usuario inativo")
    if email == get_settings().bootstrap_admin:
        return _ensure_user(connection, email, name)
    if user is None or not (
        user["role"] == "admin" or user["password_hash"] or _active_memberships(connection, user["id"])
    ):
        raise HTTPException(status_code=403, detail="conta nao autorizada para o painel")
    return user


def get_current_user(
    authorization: str = Header(default=""),
    connection: sqlite3.Connection = Depends(get_db),
) -> dict[str, Any]:
    verified = True
    if get_settings().noauth:
        user = _ensure_user(connection, get_settings().dev_email, "Dev")
    else:
        user, verified = _session_user(connection, authorization)
    if not user["ativo"]:
        raise HTTPException(status_code=403, detail="usuario inativo")

    # Sessão sem prova do e-mail (login só por texto) nunca ganha privilégios de gestão.
    memberships = _active_memberships(connection, user["id"]) if verified else []

    orgs = {}
    administered = []
    has_direct_gestor_role = False
    for row in memberships:
        org = dict(row)
        orgs[org["id"]] = {**org, "papel": "gestor"}
        if org["papel"] == "admin_orgao":
            administered.append(org)
        else:
            has_direct_gestor_role = True

    db_role = str(user["role"]) if verified else "preenchedor"
    if db_role == "admin":
        effective_role = "admin"
    elif orgs:
        effective_role = "gestor"
    else:
        effective_role = "preenchedor"

    # A gestão herdada preserva o escopo de envio que a conta já tinha.
    return {
        "id": user["id"],
        "email": user["email"],
        "email_verified": verified,
        "nome": user["nome"],
        "role": effective_role,
        "db_role": db_role,
        "orgs": list(orgs.values()),
        "orgaos_administrados": administered,
        "pode_solicitar_para_qualquer_orgao": db_role == "admin" or not has_direct_gestor_role,
        "perfil": effective_profile(db_role, administrates=bool(administered), manages=has_direct_gestor_role),
        "must_change_password": bool(user["must_change_password"]) if "must_change_password" in user.keys() else False,
        "onboarding_completed": bool(user["onboarding_completed"]) if "onboarding_completed" in user.keys() else True,
    }


def require_admin(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    if user["role"] != "admin":
        raise HTTPException(status_code=403, detail="acesso restrito ao administrador")
    return user


def require_gestor(
    org_id: int,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    if user["role"] == "admin":
        return user
    if not any(org["id"] == org_id for org in user["orgs"]):
        raise HTTPException(status_code=403, detail="acesso restrito ao gestor do orgao")
    return user


def user_can_administer_org(user: dict[str, Any], org_id: int) -> bool:
    return user["role"] == "admin" or any(item["id"] == org_id for item in user["orgaos_administrados"])


def require_org_admin(
    org_id: int, user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    if not user_can_administer_org(user, org_id):
        raise HTTPException(403, "acesso restrito ao administrador do órgão")
    return user


def require_administration(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    if user["role"] != "admin" and not user["orgaos_administrados"]:
        raise HTTPException(403, "acesso restrito à administração")
    return user


def request_org_ids(user: dict[str, Any]) -> set[int]:
    return {item["id"] for item in user["orgs"]}


def can_access_request(user: dict[str, Any], request_row: dict[str, Any]) -> bool:
    if user["role"] == "admin":
        return True
    if user["pode_solicitar_para_qualquer_orgao"] and request_row["created_by_email"] == user["email"]:
        return True
    return request_row["org_id"] in request_org_ids(user)
