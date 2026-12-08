from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends

from ..auth import get_current_user
from ..db import get_db
from ..schemas import Me

router = APIRouter(tags=["me"])


@router.get("/me", response_model=Me)
def read_me(user: dict = Depends(get_current_user)) -> Me:
    return Me(
        email=user["email"],
        nome=user["nome"],
        role=user["role"],
        orgs=user["orgs"],
        perfil=user["perfil"],
        orgaos_administrados=user["orgaos_administrados"],
        pode_solicitar_para_qualquer_orgao=user["pode_solicitar_para_qualquer_orgao"],
        must_change_password=user.get("must_change_password", False),
        onboarding_completed=user.get("onboarding_completed", True),
    )


@router.post("/me/onboarding", status_code=204)
def complete_onboarding(
    user: dict = Depends(get_current_user),
    connection: sqlite3.Connection = Depends(get_db),
) -> None:
    with connection:
        connection.execute(
            "UPDATE users SET onboarding_completed = 1 WHERE id = ?",
            (user["id"],),
        )
