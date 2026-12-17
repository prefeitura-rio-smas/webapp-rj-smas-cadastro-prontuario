from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException

from ..db import get_db
from ..schemas import Org, ProfessionalType, Unit

router = APIRouter(tags=["catalog"])


def _list_active_catalog(db, org_id: int, table: Literal["units", "professional_types"]) -> list[dict]:
    org = db.execute("SELECT id FROM orgs WHERE id = ? AND ativo = 1", (org_id,)).fetchone()
    if org is None:
        raise HTTPException(status_code=404, detail="orgao nao encontrado")
    rows = db.execute(
        f"SELECT id, org_id, nome, ativo, ordem FROM {table} WHERE org_id = ? AND ativo = 1 ORDER BY ordem, nome",
        (org_id,),
    ).fetchall()
    return [dict(row) for row in rows]


@router.get("/orgs", response_model=list[Org])
def list_orgs(db=Depends(get_db)) -> list[dict]:
    rows = db.execute(
        "SELECT id, slug, nome, sigla, ativo FROM orgs WHERE ativo = 1 ORDER BY nome"
    ).fetchall()
    return [dict(row) for row in rows]


@router.get("/orgs/{org_id}/units", response_model=list[Unit])
def list_units(org_id: int, db=Depends(get_db)) -> list[dict]:
    return _list_active_catalog(db, org_id, "units")


@router.get("/orgs/{org_id}/professional-types", response_model=list[ProfessionalType])
def list_professional_types(org_id: int, db=Depends(get_db)) -> list[dict]:
    return _list_active_catalog(db, org_id, "professional_types")
