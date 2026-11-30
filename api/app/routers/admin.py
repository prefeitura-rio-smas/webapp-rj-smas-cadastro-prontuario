from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, HTTPException

from ..auth import require_org_manager, require_super_admin
from ..config import get_settings
from ..db import get_db
from ..schemas import (
    GestorCreate,
    Org,
    OrgCreate,
    OrgUpdate,
    ProfessionalType,
    ProfessionalTypeCreate,
    Unit,
    UnitCreate,
)

router = APIRouter(tags=["admin"])


@router.post("/admin/orgs", response_model=Org, status_code=201)
def create_org(
    payload: OrgCreate,
    user: dict = Depends(require_super_admin),
    db=Depends(get_db),
) -> dict:
    try:
        with db:
            cursor = db.execute(
                "INSERT INTO orgs (slug, nome, sigla) VALUES (?, ?, ?)",
                (payload.slug, payload.nome, payload.sigla),
            )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="slug ja existe") from exc

    row = db.execute(
        "SELECT id, slug, nome, sigla, ativo FROM orgs WHERE id = ?", (cursor.lastrowid,)
    ).fetchone()
    return dict(row)


@router.patch("/admin/orgs/{org_id}", response_model=Org)
def update_org(
    org_id: int,
    payload: OrgUpdate,
    user: dict = Depends(require_super_admin),
    db=Depends(get_db),
) -> dict:
    exists = db.execute("SELECT id FROM orgs WHERE id = ?", (org_id,)).fetchone()
    if exists is None:
        raise HTTPException(status_code=404, detail="orgao nao encontrado")

    with db:
        db.execute(
            """
            UPDATE orgs
            SET nome = COALESCE(?, nome),
                sigla = COALESCE(?, sigla),
                ativo = COALESCE(?, ativo),
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE id = ?
            """,
            (
                payload.nome,
                payload.sigla,
                None if payload.ativo is None else int(payload.ativo),
                org_id,
            ),
        )

    row = db.execute(
        "SELECT id, slug, nome, sigla, ativo FROM orgs WHERE id = ?", (org_id,)
    ).fetchone()
    return dict(row)


@router.post("/admin/orgs/{org_id}/gestores", status_code=200)
def add_gestor(
    org_id: int,
    payload: GestorCreate,
    user: dict = Depends(require_super_admin),
    db=Depends(get_db),
) -> dict:
    settings = get_settings()
    org = db.execute("SELECT id FROM orgs WHERE id = ?", (org_id,)).fetchone()
    if org is None:
        raise HTTPException(status_code=404, detail="orgao nao encontrado")

    email = str(payload.email).strip().lower()
    if not email.endswith(f"@{settings.allowed_email_domain}"):
        raise HTTPException(status_code=400, detail="email fora do dominio permitido")

    existing = db.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
    with db:
        if existing is None:
            cursor = db.execute(
                "INSERT INTO users (email, nome, role) VALUES (?, NULL, 'solicitante')",
                (email,),
            )
            user_id = int(cursor.lastrowid)
        else:
            user_id = int(existing["id"])

        db.execute(
            """
            INSERT INTO user_orgs (user_id, org_id, papel, ativo)
            VALUES (?, ?, 'gestor', 1)
            ON CONFLICT(user_id, org_id) DO UPDATE SET ativo = 1, papel = 'gestor'
            """,
            (user_id, org_id),
        )

    return {"ok": True, "user_id": user_id}


@router.post("/admin/orgs/{org_id}/units", response_model=Unit, status_code=201)
def create_unit(
    org_id: int,
    payload: UnitCreate,
    user: dict = Depends(require_org_manager),
    db=Depends(get_db),
) -> dict:
    org = db.execute("SELECT id FROM orgs WHERE id = ?", (org_id,)).fetchone()
    if org is None:
        raise HTTPException(status_code=404, detail="orgao nao encontrado")

    try:
        with db:
            cursor = db.execute(
                "INSERT INTO units (org_id, nome, ordem) VALUES (?, ?, ?)",
                (org_id, payload.nome, payload.ordem),
            )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="unidade ja existe no orgao") from exc

    row = db.execute(
        "SELECT id, org_id, nome, ativo, ordem FROM units WHERE id = ?", (cursor.lastrowid,)
    ).fetchone()
    return dict(row)


@router.post(
    "/admin/orgs/{org_id}/professional-types",
    response_model=ProfessionalType,
    status_code=201,
)
def create_professional_type(
    org_id: int,
    payload: ProfessionalTypeCreate,
    user: dict = Depends(require_org_manager),
    db=Depends(get_db),
) -> dict:
    org = db.execute("SELECT id FROM orgs WHERE id = ?", (org_id,)).fetchone()
    if org is None:
        raise HTTPException(status_code=404, detail="orgao nao encontrado")

    try:
        with db:
            cursor = db.execute(
                "INSERT INTO professional_types (org_id, nome, ordem) VALUES (?, ?, ?)",
                (org_id, payload.nome, payload.ordem),
            )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="tipo ja existe no orgao") from exc

    row = db.execute(
        "SELECT id, org_id, nome, ativo, ordem FROM professional_types WHERE id = ?",
        (cursor.lastrowid,),
    ).fetchone()
    return dict(row)
