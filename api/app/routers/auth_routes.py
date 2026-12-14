from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from ..auth import (
    _ensure_user,
    _hash_token,
    _validate_email,
    create_session,
    get_current_user,
    google_panel_user,
    hash_password,
    revoke_session,
    validate_strong_password,
    verify_google_credential,
    verify_password,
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


class PasswordLogin(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


@router.post("/password", response_model=SessionOut)
def login_password(body: PasswordLogin, connection: sqlite3.Connection = Depends(get_db)) -> SessionOut:
    """Autentica um usuário do painel cadastrado pelo Master usando e-mail e senha."""
    email = body.email.strip().lower()
    row = connection.execute(
        "SELECT id, email, ativo, password_hash FROM users WHERE email = ?",
        (email,),
    ).fetchone()
    stored_hash = row["password_hash"] if row is not None else None
    password_ok = verify_password(body.password, stored_hash)
    if row is None or not password_ok:
        raise HTTPException(status_code=401, detail="e-mail ou senha invalidos")
    if not row["ativo"]:
        raise HTTPException(status_code=403, detail="usuario inativo")
    token, ttl = create_session(connection, row["id"], verified=True)
    return SessionOut(token=token, expires_in=ttl, email=row["email"])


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


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=8, max_length=256)


@router.post("/change-password", status_code=204)
def change_password(
    body: ChangePasswordIn,
    authorization: str = Header(default=""),
    user: dict = Depends(get_current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    """Permite que o usuário autenticado altere a própria senha para uma senha forte."""
    row = connection.execute(
        "SELECT id, password_hash FROM users WHERE id = ?",
        (user["id"],),
    ).fetchone()
    if row is None or not verify_password(body.current_password, row["password_hash"]):
        raise HTTPException(status_code=400, detail="senha atual incorreta")
    if body.new_password == body.current_password:
        raise HTTPException(status_code=400, detail="a nova senha deve ser diferente da senha atual")
    validate_strong_password(body.new_password)
    new_hash = hash_password(body.new_password)
    current_token = authorization[7:].strip() if authorization.startswith("Bearer ") else ""
    with connection:
        connection.execute(
            "UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?",
            (new_hash, user["id"]),
        )
        if current_token:
            connection.execute(
                "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
                (user["id"], _hash_token(current_token)),
            )


@router.post("/logout", status_code=204)
def logout(
    authorization: str = Header(default=""),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    revoke_session(connection, authorization)
