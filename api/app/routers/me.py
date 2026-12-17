from __future__ import annotations

from fastapi import APIRouter, Depends

from ..auth import get_current_user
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
    )
