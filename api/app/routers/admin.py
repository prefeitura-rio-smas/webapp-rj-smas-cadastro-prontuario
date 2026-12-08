from __future__ import annotations

import re
import sqlite3
import unicodedata

from fastapi import APIRouter, Depends, HTTPException, Query

from ..auth import effective_profile, hash_password, require_admin, require_administration, require_org_admin
from ..completion_mail import enqueue_welcome_mail
from ..db import db_status_summary, get_db
from ..schemas import (
    AdminUser,
    AdminUserCreate,
    AuditEventOut,
    ExportAuditOut,
    Gestor,
    GestorCreate,
    Org,
    OrgCreate,
    OrgDetail,
    OrgUpdate,
    Profile,
    ProfessionalType,
    ProfessionalTypeCreate,
    ProfessionalTypeUpdate,
    Unit,
    UnitCreate,
    UnitUpdate,
    UserPasswordUpdate,
    UserRoleUpdate,
)

router = APIRouter(tags=["admin"])

_ORG_COLUMNS = "id, slug, nome, sigla, ativo"


def _slugify(value: str) -> str:
    ascii_text = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "-", ascii_text).strip("-")[:50].strip("-")


def _unique_slug(db, nome: str, sigla: str | None) -> str:
    base = _slugify(sigla) if sigla else ""
    if len(base) < 2:
        base = _slugify(nome)
    if len(base) < 2:
        base = "orgao"

    candidate = base
    suffix = 2
    while db.execute("SELECT 1 FROM orgs WHERE slug = ?", (candidate,)).fetchone() is not None:
        tail = f"-{suffix}"
        candidate = f"{base[: 50 - len(tail)].rstrip('-')}{tail}"
        suffix += 1
    return candidate


def _org_or_404(db, org_id: int):
    org = db.execute(f"SELECT {_ORG_COLUMNS} FROM orgs WHERE id = ?", (org_id,)).fetchone()
    if org is None:
        raise HTTPException(status_code=404, detail="orgao nao encontrado")
    return org


def _admin_users(db, rows) -> list[AdminUser]:
    if not rows:
        return []

    user_ids = [row["id"] for row in rows]
    placeholders = ", ".join("?" for _ in user_ids)
    memberships = db.execute(
        f"""
        SELECT uo.user_id, o.id, o.slug, o.nome, uo.papel
        FROM user_orgs uo
        JOIN orgs o ON o.id = uo.org_id
        WHERE uo.user_id IN ({placeholders}) AND uo.ativo = 1 AND o.ativo = 1
        ORDER BY o.nome
        """,
        user_ids,
    )
    administrations = db.execute(
        f"""
        SELECT a.user_id, o.id, o.slug, o.nome, 'admin_orgao' AS papel
        FROM org_admins a
        JOIN orgs o ON o.id = a.org_id
        WHERE a.user_id IN ({placeholders}) AND o.ativo = 1
        ORDER BY o.nome
        """,
        user_ids,
    )

    orgs_by_user: dict[int, list[dict]] = {}
    administered_by_user: dict[int, list[dict]] = {}
    for links, by_user in ((memberships, orgs_by_user), (administrations, administered_by_user)):
        for link in links:
            org = dict(link)
            by_user.setdefault(org.pop("user_id"), []).append(org)

    users = []
    for row in rows:
        orgs = orgs_by_user.get(row["id"], [])
        administered = administered_by_user.get(row["id"], [])
        users.append(AdminUser(
            **dict(row),
            orgs=orgs,
            orgaos_administrados=administered,
            perfil=effective_profile(row["role"], administrates=bool(administered), manages=bool(orgs)),
        ))
    return users


@router.get("/admin/orgs", response_model=list[Org])
def list_admin_orgs(user: dict = Depends(require_administration), db=Depends(get_db)) -> list[dict]:
    if user["role"] == "admin":
        rows = db.execute(f"SELECT {_ORG_COLUMNS} FROM orgs ORDER BY nome").fetchall()
    else:
        rows = db.execute(
            f"""SELECT {_ORG_COLUMNS} FROM orgs WHERE ativo = 1 AND id IN (
                SELECT org_id FROM org_admins WHERE user_id = ?
            ) ORDER BY nome""",
            (user["id"],),
        ).fetchall()
    return [dict(row) for row in rows]


@router.post("/admin/orgs", response_model=Org, status_code=201)
def create_org(
    payload: OrgCreate,
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> dict:
    try:
        with db:
            db.execute("BEGIN IMMEDIATE")
            slug = payload.slug or _unique_slug(db, payload.nome, payload.sigla)
            cursor = db.execute(
                "INSERT INTO orgs (slug, nome, sigla) VALUES (?, ?, ?)",
                (slug, payload.nome, payload.sigla),
            )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="slug ja existe") from exc

    row = db.execute(
        f"SELECT {_ORG_COLUMNS} FROM orgs WHERE id = ?", (cursor.lastrowid,)
    ).fetchone()
    return dict(row)


@router.get("/admin/orgs/{org_id}", response_model=OrgDetail)
def get_admin_org(
    org_id: int,
    user: dict = Depends(require_org_admin),
    db=Depends(get_db),
) -> OrgDetail:
    org = _org_or_404(db, org_id)
    gestores = (
        db.execute(
            """
            SELECT u.id AS user_id, u.email, u.nome, uo.ativo
            FROM user_orgs uo
            JOIN users u ON u.id = uo.user_id
            WHERE uo.org_id = ? AND uo.papel = 'gestor'
            ORDER BY u.email
            """,
            (org_id,),
        ).fetchall()
        if user["role"] == "admin"
        else []
    )
    units = db.execute(
        "SELECT id, org_id, nome, ativo, ordem FROM units WHERE org_id = ? ORDER BY ordem, nome",
        (org_id,),
    ).fetchall()
    professional_types = db.execute(
        """
        SELECT id, org_id, nome, ativo, ordem
        FROM professional_types
        WHERE org_id = ?
        ORDER BY ordem, nome
        """,
        (org_id,),
    ).fetchall()

    return OrgDetail(
        org=Org(**dict(org)),
        gestores=[Gestor(**dict(row)) for row in gestores],
        units=[Unit(**dict(row)) for row in units],
        professional_types=[ProfessionalType(**dict(row)) for row in professional_types],
    )


@router.patch("/admin/orgs/{org_id}", response_model=Org)
def update_org(
    org_id: int,
    payload: OrgUpdate,
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> dict:
    _org_or_404(db, org_id)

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
        f"SELECT {_ORG_COLUMNS} FROM orgs WHERE id = ?", (org_id,)
    ).fetchone()
    return dict(row)


@router.get("/admin/orgs/{org_id}/gestores", response_model=list[Gestor])
def list_gestores(
    org_id: int,
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> list[dict]:
    _org_or_404(db, org_id)
    rows = db.execute(
        """
        SELECT u.id AS user_id, u.email, u.nome, uo.ativo
        FROM user_orgs uo
        JOIN users u ON u.id = uo.user_id
        WHERE uo.org_id = ? AND uo.papel = 'gestor'
        ORDER BY u.email
        """,
        (org_id,),
    ).fetchall()
    return [dict(row) for row in rows]


@router.post("/admin/orgs/{org_id}/gestores", status_code=200)
def add_gestor(
    org_id: int,
    payload: GestorCreate,
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> dict:
    _org_or_404(db, org_id)

    email = str(payload.email).strip().lower()

    with db:
        db.execute(
            "INSERT INTO users (email, nome, role) VALUES (?, NULL, 'preenchedor') ON CONFLICT(email) DO NOTHING",
            (email,),
        )
        existing = db.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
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


@router.delete("/admin/orgs/{org_id}/gestores/{user_id}", status_code=200)
def remove_gestor(
    org_id: int,
    user_id: int,
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> dict:
    _org_or_404(db, org_id)
    row = db.execute(
        "SELECT user_id FROM user_orgs WHERE user_id = ? AND org_id = ?",
        (user_id, org_id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="vinculo nao encontrado")

    with db:
        db.execute(
            "UPDATE user_orgs SET ativo = 0 WHERE user_id = ? AND org_id = ?",
            (user_id, org_id),
        )
    return {"ok": True}


@router.get("/admin/orgs/{org_id}/units", response_model=list[Unit])
def list_admin_units(
    org_id: int,
    user: dict = Depends(require_org_admin),
    db=Depends(get_db),
) -> list[dict]:
    _org_or_404(db, org_id)
    rows = db.execute(
        "SELECT id, org_id, nome, ativo, ordem FROM units WHERE org_id = ? ORDER BY ordem, nome",
        (org_id,),
    ).fetchall()
    return [dict(row) for row in rows]


@router.post("/admin/orgs/{org_id}/units", response_model=Unit, status_code=201)
def create_unit(
    org_id: int,
    payload: UnitCreate,
    user: dict = Depends(require_org_admin),
    db=Depends(get_db),
) -> dict:
    _org_or_404(db, org_id)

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


@router.patch("/admin/orgs/{org_id}/units/{unit_id}", response_model=Unit)
def update_unit(
    org_id: int,
    unit_id: int,
    payload: UnitUpdate,
    user: dict = Depends(require_org_admin),
    db=Depends(get_db),
) -> dict:
    _org_or_404(db, org_id)
    existing = db.execute(
        "SELECT id FROM units WHERE id = ? AND org_id = ?", (unit_id, org_id)
    ).fetchone()
    if existing is None:
        raise HTTPException(status_code=404, detail="unidade nao encontrada")

    try:
        with db:
            db.execute(
                """
                UPDATE units
                SET nome = COALESCE(?, nome),
                    ativo = COALESCE(?, ativo),
                    ordem = COALESCE(?, ordem)
                WHERE id = ?
                """,
                (
                    payload.nome,
                    None if payload.ativo is None else int(payload.ativo),
                    payload.ordem,
                    unit_id,
                ),
            )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="unidade ja existe no orgao") from exc

    row = db.execute(
        "SELECT id, org_id, nome, ativo, ordem FROM units WHERE id = ?", (unit_id,)
    ).fetchone()
    return dict(row)


@router.get(
    "/admin/orgs/{org_id}/professional-types",
    response_model=list[ProfessionalType],
)
def list_admin_professional_types(
    org_id: int,
    user: dict = Depends(require_org_admin),
    db=Depends(get_db),
) -> list[dict]:
    _org_or_404(db, org_id)
    rows = db.execute(
        """
        SELECT id, org_id, nome, ativo, ordem
        FROM professional_types
        WHERE org_id = ?
        ORDER BY ordem, nome
        """,
        (org_id,),
    ).fetchall()
    return [dict(row) for row in rows]


@router.post(
    "/admin/orgs/{org_id}/professional-types",
    response_model=ProfessionalType,
    status_code=201,
)
def create_professional_type(
    org_id: int,
    payload: ProfessionalTypeCreate,
    user: dict = Depends(require_org_admin),
    db=Depends(get_db),
) -> dict:
    _org_or_404(db, org_id)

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


@router.patch(
    "/admin/orgs/{org_id}/professional-types/{type_id}",
    response_model=ProfessionalType,
)
def update_professional_type(
    org_id: int,
    type_id: int,
    payload: ProfessionalTypeUpdate,
    user: dict = Depends(require_org_admin),
    db=Depends(get_db),
) -> dict:
    _org_or_404(db, org_id)
    existing = db.execute(
        "SELECT id FROM professional_types WHERE id = ? AND org_id = ?",
        (type_id, org_id),
    ).fetchone()
    if existing is None:
        raise HTTPException(status_code=404, detail="tipo nao encontrado")

    try:
        with db:
            db.execute(
                """
                UPDATE professional_types
                SET nome = COALESCE(?, nome),
                    ativo = COALESCE(?, ativo),
                    ordem = COALESCE(?, ordem)
                WHERE id = ?
                """,
                (
                    payload.nome,
                    None if payload.ativo is None else int(payload.ativo),
                    payload.ordem,
                    type_id,
                ),
            )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="tipo ja existe no orgao") from exc

    row = db.execute(
        "SELECT id, org_id, nome, ativo, ordem FROM professional_types WHERE id = ?",
        (type_id,),
    ).fetchone()
    return dict(row)


_USER_ADMIN_COLUMNS = "id, email, nome, role, ativo, (password_hash IS NOT NULL) AS tem_senha, must_change_password"


def _active_org_or_400(db, org_id: int) -> None:
    row = db.execute("SELECT id, ativo FROM orgs WHERE id = ?", (org_id,)).fetchone()
    if row is None or not row["ativo"]:
        raise HTTPException(status_code=400, detail="orgao invalido ou inativo")


def _apply_user_profile(db, user_id: int, perfil: Profile, org_id: int | None) -> None:
    if perfil == "master":
        db.execute("UPDATE users SET role = 'admin' WHERE id = ?", (user_id,))
        db.execute("DELETE FROM org_admins WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM user_orgs WHERE user_id = ?", (user_id,))
        return

    if perfil == "preenchedor":
        db.execute("UPDATE users SET role = 'preenchedor' WHERE id = ?", (user_id,))
        db.execute("DELETE FROM org_admins WHERE user_id = ?", (user_id,))
        db.execute("DELETE FROM user_orgs WHERE user_id = ?", (user_id,))
        return

    target_org_ids: list[int] = []
    if org_id is not None:
        _active_org_or_400(db, org_id)
        target_org_ids = [org_id]
    else:
        existing_admin = [
            row["org_id"]
            for row in db.execute(
                """
                SELECT a.org_id FROM org_admins a
                JOIN orgs o ON o.id = a.org_id
                WHERE a.user_id = ? AND o.ativo = 1
                ORDER BY a.org_id
                """,
                (user_id,),
            ).fetchall()
        ]
        existing_gestor = [
            row["org_id"]
            for row in db.execute(
                """
                SELECT uo.org_id FROM user_orgs uo
                JOIN orgs o ON o.id = uo.org_id
                WHERE uo.user_id = ? AND uo.ativo = 1 AND o.ativo = 1
                ORDER BY uo.org_id
                """,
                (user_id,),
            ).fetchall()
        ]
        target_org_ids = list(dict.fromkeys([*existing_admin, *existing_gestor]))

    if not target_org_ids:
        raise HTTPException(status_code=400, detail="selecione um orgao para o perfil")

    db.execute("UPDATE users SET role = 'preenchedor' WHERE id = ?", (user_id,))
    db.execute("DELETE FROM org_admins WHERE user_id = ?", (user_id,))
    db.execute("DELETE FROM user_orgs WHERE user_id = ?", (user_id,))

    if perfil == "admin_orgao":
        for oid in target_org_ids:
            db.execute(
                "INSERT INTO org_admins (org_id, user_id) VALUES (?, ?) ON CONFLICT(org_id, user_id) DO NOTHING",
                (oid, user_id),
            )
    else:
        for oid in target_org_ids:
            db.execute(
                """
                INSERT INTO user_orgs (user_id, org_id, papel, ativo)
                VALUES (?, ?, 'gestor', 1)
                ON CONFLICT(user_id, org_id) DO UPDATE SET papel = 'gestor', ativo = 1
                """,
                (user_id, oid),
            )


@router.get("/admin/users", response_model=list[AdminUser])
def list_users(
    limit: int = Query(default=500, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> list[AdminUser]:
    rows = db.execute(
        f"SELECT {_USER_ADMIN_COLUMNS} FROM users ORDER BY email LIMIT ? OFFSET ?",
        (limit, offset),
    ).fetchall()
    return _admin_users(db, rows)


@router.post("/admin/users", response_model=AdminUser, status_code=201)
def create_user(
    payload: AdminUserCreate,
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> AdminUser:
    email = str(payload.email).strip().lower()
    nome = payload.nome.strip() if payload.nome else None
    perfil: Profile = payload.perfil or ("master" if payload.role == "admin" else "preenchedor")
    if perfil in {"admin_orgao", "gestor"} and payload.org_id is None:
        raise HTTPException(status_code=400, detail="selecione um orgao para o perfil")

    if payload.cpf:
        raw_password = payload.cpf[:6]
        must_change = 1
        onboarding_done = 0
    else:
        assert payload.password is not None
        raw_password = payload.password
        must_change = 0
        onboarding_done = 1

    password_hash = hash_password(raw_password)
    try:
        with db:
            db.execute("BEGIN IMMEDIATE")
            org_nome: str | None = None
            if payload.org_id is not None and perfil in {"admin_orgao", "gestor"}:
                _active_org_or_400(db, payload.org_id)
                org_row = db.execute("SELECT nome FROM orgs WHERE id = ?", (payload.org_id,)).fetchone()
                org_nome = str(org_row["nome"]) if org_row else None
            db_role = "admin" if perfil == "master" else "preenchedor"
            cursor = db.execute(
                """
                INSERT INTO users (email, nome, role, ativo, password_hash, cpf, must_change_password, onboarding_completed)
                VALUES (?, ?, ?, 1, ?, ?, ?, ?)
                """,
                (email, nome, db_role, password_hash, payload.cpf, must_change, onboarding_done),
            )
            user_id = cursor.lastrowid
            assert user_id is not None
            if perfil in {"admin_orgao", "gestor"}:
                _apply_user_profile(db, user_id, perfil, payload.org_id)
            enqueue_welcome_mail(
                db,
                user_id=user_id,
                recipient=email,
                nome=nome,
                perfil=perfil,
                org_nome=org_nome,
                uses_cpf_temp_password=bool(payload.cpf),
            )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(status_code=409, detail="usuario ja cadastrado") from exc

    row = db.execute(
        f"SELECT {_USER_ADMIN_COLUMNS} FROM users WHERE id = ?", (user_id,)
    ).fetchone()
    return _admin_users(db, [row])[0]


@router.post("/admin/users/{user_id}/password", response_model=AdminUser)
def set_user_password(
    user_id: int,
    payload: UserPasswordUpdate,
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> AdminUser:
    password_hash = hash_password(payload.password)
    with db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT id FROM users WHERE id = ?", (user_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="usuario nao encontrado")
        must_change = 1 if user_id != user["id"] else 0
        db.execute(
            "UPDATE users SET password_hash = ?, must_change_password = ? WHERE id = ?",
            (password_hash, must_change, user_id),
        )
        if user_id != user["id"]:
            db.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))

    updated = db.execute(
        f"SELECT {_USER_ADMIN_COLUMNS} FROM users WHERE id = ?", (user_id,)
    ).fetchone()
    return _admin_users(db, [updated])[0]


@router.patch("/admin/users/{user_id}", response_model=AdminUser)
def update_user_role(
    user_id: int,
    payload: UserRoleUpdate,
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> AdminUser:
    target_role = (
        ("admin" if payload.perfil == "master" else "preenchedor")
        if payload.perfil is not None
        else payload.role
    )
    if user_id == user["id"] and target_role is not None and target_role != "admin":
        raise HTTPException(status_code=400, detail="nao pode rebaixar a si mesmo")
    if user_id == user["id"] and payload.ativo is False:
        raise HTTPException(status_code=400, detail="nao pode desativar a si mesmo")

    with db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            f"SELECT {_USER_ADMIN_COLUMNS} FROM users WHERE id = ?", (user_id,)
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="usuario nao encontrado")

        losing_admin = (
            row["role"] == "admin"
            and bool(row["ativo"])
            and ((target_role is not None and target_role != "admin") or payload.ativo is False)
        )
        if losing_admin:
            active_admins = db.execute(
                "SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND ativo = 1"
            ).fetchone()["total"]
            if active_admins <= 1:
                raise HTTPException(status_code=400, detail="nao pode remover o ultimo administrador ativo")

        if payload.perfil is not None:
            _apply_user_profile(db, user_id, payload.perfil, payload.org_id)
        elif target_role is not None:
            db.execute("UPDATE users SET role = ? WHERE id = ?", (target_role, user_id))

        if payload.ativo is not None:
            db.execute("UPDATE users SET ativo = ? WHERE id = ?", (int(payload.ativo), user_id))
            if not payload.ativo:
                db.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))

    row = db.execute(
        f"SELECT {_USER_ADMIN_COLUMNS} FROM users WHERE id = ?", (user_id,)
    ).fetchone()
    return _admin_users(db, [row])[0]


@router.delete("/admin/users/{user_id}", status_code=204)
def delete_user(
    user_id: int,
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> None:
    if user_id == user["id"]:
        raise HTTPException(status_code=400, detail="nao pode excluir a si mesmo")

    with db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT id, role, ativo FROM users WHERE id = ?", (user_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="usuario nao encontrado")
        if row["role"] == "admin" and row["ativo"]:
            active_admins = db.execute(
                "SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND ativo = 1"
            ).fetchone()["total"]
            if active_admins <= 1:
                raise HTTPException(status_code=400, detail="nao pode remover o ultimo administrador ativo")
        db.execute("DELETE FROM users WHERE id = ?", (user_id,))


@router.get("/admin/orgs/{org_id}/administradores", response_model=list[Gestor])
def list_org_admins(org_id: int, user: dict = Depends(require_admin), db=Depends(get_db)):
    _org_or_404(db, org_id)
    return [dict(row) for row in db.execute(
        """SELECT u.id AS user_id, u.email, u.nome, u.ativo FROM org_admins a
           JOIN users u ON u.id = a.user_id WHERE a.org_id = ? ORDER BY u.email""",
        (org_id,),
    )]


@router.post("/admin/orgs/{org_id}/administradores")
def add_org_admin(org_id: int, payload: GestorCreate, user: dict = Depends(require_admin), db=Depends(get_db)):
    _org_or_404(db, org_id)
    email = str(payload.email).strip().lower()
    with db:
        db.execute("INSERT INTO users (email) VALUES (?) ON CONFLICT(email) DO NOTHING", (email,))
        db.execute(
            """INSERT INTO org_admins (org_id, user_id) SELECT ?, id FROM users WHERE email = ?
               ON CONFLICT(org_id, user_id) DO NOTHING""",
            (org_id, email),
        )
    return {"ok": True}


@router.delete("/admin/orgs/{org_id}/administradores/{user_id}")
def remove_org_admin(org_id: int, user_id: int, user: dict = Depends(require_admin), db=Depends(get_db)):
    _org_or_404(db, org_id)
    with db:
        db.execute("DELETE FROM org_admins WHERE org_id = ? AND user_id = ?", (org_id, user_id))
    return {"ok": True}


@router.get("/admin/db-status")
def get_db_status(user: dict = Depends(require_admin), db=Depends(get_db)):
    return db_status_summary(db)


@router.get("/admin/audit/exports", response_model=list[ExportAuditOut])
def list_export_audit(
    limit: int = Query(default=50, ge=1, le=200),
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> list[dict]:
    rows = db.execute(
        """
        SELECT id, actor_email, export_format, org_id, status_filter,
               since_filter, until_filter, record_count, created_at
        FROM export_audit_logs
        ORDER BY id DESC
        LIMIT ?
        """,
        (limit,),
    ).fetchall()
    return [dict(row) for row in rows]


@router.get("/admin/audit/events", response_model=list[AuditEventOut])
def list_audit_events(
    limit: int = Query(default=100, ge=1, le=500),
    tipo: str | None = Query(default=None),
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> list[dict]:
    clauses: list[str] = []
    params: list[object] = []
    if tipo is not None and tipo.strip():
        clauses.append("e.tipo = ?")
        params.append(tipo.strip())
    where_sql = f" WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(limit)
    rows = db.execute(
        f"""
        SELECT e.id, e.request_id, r.protocolo, o.nome AS org_nome,
               e.tipo, e.actor_email, e.origem, e.antes, e.depois, e.created_at
        FROM request_events e
        JOIN requests r ON r.id = e.request_id
        JOIN orgs o ON o.id = r.org_id
        {where_sql}
        ORDER BY e.id DESC
        LIMIT ?
        """,
        params,
    ).fetchall()
    return [dict(row) for row in rows]
