from __future__ import annotations

import sqlite3
from typing import Any

from fastapi import Depends, Header, HTTPException
from google.auth.transport import requests as grequests
from google.oauth2 import id_token

from .config import get_settings
from .db import connect


def _verify(authorization: str) -> dict[str, Any]:
    settings = get_settings()

    if settings.noauth:
        return {"email": settings.dev_email, "email_verified": True, "name": "Dev"}

    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="sem token")

    token = authorization[7:].strip()
    if not token:
        raise HTTPException(status_code=401, detail="token vazio")

    try:
        info = id_token.verify_firebase_token(
            token,
            grequests.Request(),
            settings.firebase_project,
            clock_skew_in_seconds=60,
        )
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=401, detail="token invalido") from exc

    if not info.get("email_verified"):
        raise HTTPException(status_code=403, detail="email nao verificado")

    email = (info.get("email") or "").strip().lower()
    if not email:
        raise HTTPException(status_code=401, detail="token sem email")

    if not email.endswith(f"@{settings.allowed_email_domain}"):
        raise HTTPException(status_code=403, detail="dominio nao autorizado")

    info["email"] = email
    return info


def _ensure_user(connection: sqlite3.Connection, email: str, name: str | None) -> sqlite3.Row:
    settings = get_settings()
    row = connection.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if row is not None:
        return row

    role = "super_admin" if settings.bootstrap_admin and email == settings.bootstrap_admin else "solicitante"
    with connection:
        connection.execute(
            "INSERT INTO users (email, nome, role) VALUES (?, ?, ?)",
            (email, name, role),
        )

    row = connection.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if row is None:
        raise HTTPException(status_code=500, detail="falha ao provisionar usuario")
    return row


def get_current_user(authorization: str = Header(default="")) -> dict[str, Any]:
    info = _verify(authorization)
    connection = connect()
    try:
        user = _ensure_user(connection, info["email"], info.get("name"))
        orgs = connection.execute(
            """
            SELECT o.id, o.slug, o.nome, uo.papel
            FROM user_orgs uo
            JOIN orgs o ON o.id = uo.org_id
            WHERE uo.user_id = ? AND uo.ativo = 1 AND o.ativo = 1
            ORDER BY o.nome
            """,
            (user["id"],),
        ).fetchall()

        return {
            "id": user["id"],
            "email": user["email"],
            "nome": user["nome"],
            "role": user["role"],
            "orgs": [dict(row) for row in orgs],
        }
    finally:
        connection.close()


def require_super_admin(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    if user["role"] != "super_admin":
        raise HTTPException(status_code=403, detail="acesso restrito ao administrador")
    return user


def require_org_manager(
    org_id: int,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    if user["role"] == "super_admin":
        return user
    if not any(org["id"] == org_id for org in user["orgs"]):
        raise HTTPException(status_code=403, detail="acesso restrito ao gestor do orgao")
    return user


def user_manages_org(user: dict[str, Any], org_id: int) -> bool:
    return user["role"] == "super_admin" or any(org["id"] == org_id for org in user["orgs"])


def can_access_request(user: dict[str, Any], request_row: dict[str, Any]) -> bool:
    if user["role"] == "super_admin":
        return True
    if request_row["created_by_email"] == user["email"]:
        return True
    return user_manages_org(user, request_row["org_id"])
