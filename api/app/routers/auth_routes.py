from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from ..auth import (
    _ensure_user,
    _validate_email,
    create_session,
    google_panel_user,
    revoke_session,
    verify_google_credential,
    verify_workspace_ticket,
)
from ..config import get_settings
from ..db import get_db

router = APIRouter(prefix="/auth", tags=["auth"])


class GoogleLogin(BaseModel):
    credential: str = Field(min_length=10, max_length=4096)


class SessionOut(BaseModel):
    token: str
    expires_in: int
    email: str


def _google_session(credential: str, connection: sqlite3.Connection, *, panel: bool) -> SessionOut:
    info = verify_google_credential(credential)
    if panel:
        user = google_panel_user(connection, info["email"], info.get("name"))
    else:
        user = _ensure_user(connection, info["email"], info.get("name"))
    if not user["ativo"]:
        raise HTTPException(status_code=403, detail="usuario inativo")
    token, ttl = create_session(connection, user["id"])
    return SessionOut(token=token, expires_in=ttl, email=user["email"])


@router.post("/google", response_model=SessionOut)
def login_google(body: GoogleLogin, connection: sqlite3.Connection = Depends(get_db)) -> SessionOut:
    return _google_session(body.credential, connection, panel=False)


@router.post("/google/painel", response_model=SessionOut)
def login_google_panel(body: GoogleLogin, connection: sqlite3.Connection = Depends(get_db)) -> SessionOut:
    return _google_session(body.credential, connection, panel=True)


class EmailLogin(BaseModel):
    email: str = Field(min_length=3, max_length=254)


@router.post("/email", response_model=SessionOut)
def login_email(body: EmailLogin, connection: sqlite3.Connection = Depends(get_db)) -> SessionOut:
    """Login só por texto do e-mail: valida o domínio, mas NÃO prova a identidade.

    A sessão é criada sem verificação e fica limitada ao perfil de preenchedor.
    """
    if not get_settings().email_login:
        raise HTTPException(status_code=404, detail="login por e-mail desabilitado")
    email = _validate_email(body.email)
    user = _ensure_user(connection, email, None)
    if not user["ativo"]:
        raise HTTPException(status_code=403, detail="usuario inativo")
    token, ttl = create_session(connection, user["id"], verified=False)
    return SessionOut(token=token, expires_in=ttl, email=user["email"])


class WorkspaceTicketLogin(BaseModel):
    ticket: str = Field(min_length=10, max_length=4096)


@router.post("/workspace-ticket", response_model=SessionOut)
def login_workspace_ticket(
    body: WorkspaceTicketLogin,
    connection: sqlite3.Connection = Depends(get_db),
) -> SessionOut:
    """Troca um ticket curto assinado pela ponte Apps Script (@prefeitura.rio) por sessão SQLite."""
    info = verify_workspace_ticket(body.ticket)
    user = _ensure_user(connection, info["email"], info.get("name"))
    if not user["ativo"]:
        raise HTTPException(status_code=403, detail="usuario inativo")
    token, ttl = create_session(connection, user["id"], verified=True)
    return SessionOut(token=token, expires_in=ttl, email=user["email"])


@router.post("/logout", status_code=204)
def logout(
    authorization: str = Header(default=""),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    revoke_session(connection, authorization)
