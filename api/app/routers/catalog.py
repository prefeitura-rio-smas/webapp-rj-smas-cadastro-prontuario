from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException

from ..auth import get_current_user
from ..db import get_db
from ..schemas import Org, ProfessionalType, Unit

router = APIRouter(tags=["catalog"])


@router.get("/orgs", response_model=list[Org])
def list_orgs(user: dict = Depends(get_current_user), db=Depends(get_db)) -> list[dict]:
    rows = db.execute(
        "SELECT id, slug, nome, sigla, ativo FROM orgs WHERE ativo = 1 ORDER BY nome"
    ).fetchall()
    return [dict(row) for row in rows]


@router.get("/orgs/{org_id}/units", response_model=list[Unit])
def list_units(
    org_id: int,
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
) -> list[dict]:
    org = db.execute("SELECT id FROM orgs WHERE id = ? AND ativo = 1", (org_id,)).fetchone()
    if org is None:
        raise HTTPException(status_code=404, detail="orgao nao encontrado")

    rows = db.execute(
        "SELECT id, org_id, nome, ativo, ordem FROM units WHERE org_id = ? AND ativo = 1 ORDER BY ordem, nome",
        (org_id,),
    ).fetchall()
    return [dict(row) for row in rows]


@router.get("/orgs/{org_id}/professional-types", response_model=list[ProfessionalType])
def list_professional_types(
    org_id: int,
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
) -> list[dict]:
    org = db.execute("SELECT id FROM orgs WHERE id = ? AND ativo = 1", (org_id,)).fetchone()
    if org is None:
        raise HTTPException(status_code=404, detail="orgao nao encontrado")

    rows = db.execute(
        "SELECT id, org_id, nome, ativo, ordem FROM professional_types WHERE org_id = ? AND ativo = 1 ORDER BY ordem, nome",
        (org_id,),
    ).fetchall()
    return [dict(row) for row in rows]
