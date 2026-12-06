from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query

from ..auth import can_access_request, get_current_user, get_panel_user, request_org_ids, user_can_administer_org
from ..completion_mail import enqueue_completion_mail
from ..db import get_db
from ..schemas import RequestCreate, RequestOut, StatusUpdate
from ..forms import validate_submission
from ..sheets import enqueue_sheet_sync

router = APIRouter(tags=["requests"])

_SELECT = """
SELECT r.*, o.nome AS org_nome, u.nome AS unit_nome, p.nome AS professional_type_nome, a.version_id AS form_version_id,
       a.answers AS form_answers, v.questions AS form_questions,
       (SELECT CASE MAX(CASE m.status WHEN 'review' THEN 3 WHEN 'accepted' THEN 1 ELSE 2 END)
               WHEN 3 THEN 'verificar' WHEN 2 THEN 'pendente' WHEN 1 THEN 'aceita' END
        FROM request_completion_mail m WHERE m.request_id = r.id) AS notificacao_conclusao
FROM requests r
JOIN orgs o ON o.id = r.org_id
JOIN units u ON u.id = r.unit_id
JOIN professional_types p ON p.id = r.professional_type_id
LEFT JOIN request_form_answers a ON a.request_id = r.id
LEFT JOIN form_versions v ON v.id = a.version_id
"""

_OPEN_STATUSES = {"PENDENTE", "EM_ANDAMENTO"}


def _status_permissions(user, row):
    can_manage = user["role"] == "admin" or row["org_id"] in request_org_ids(user)
    is_author = user.get("email_verified", False) and row["created_by_email"] == user["email"]
    return can_manage, can_manage or is_author


def _record(row, user):
    data = dict(row)
    can_complete, can_cancel = _status_permissions(user, data)
    is_open = data["status"] in _OPEN_STATUSES
    data["pode_concluir"] = can_complete and is_open
    data["pode_cancelar"] = can_cancel and is_open
    if not can_complete:
        data["notificacao_conclusao"] = None
    if data["form_version_id"] is not None:
        answers = json.loads(data["form_answers"])
        data["respostas_extras"] = [
            {"label": question["label"], "value": answers[question["id"]]}
            for question in json.loads(data["form_questions"]) if question["id"] in answers
        ]
    return RequestOut.model_validate(data)


def _fetch(db, request_id: int, user) -> RequestOut:
    row = db.execute(f"{_SELECT} WHERE r.id = ?", (request_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="solicitacao nao encontrada")
    return _record(row, user)


@router.post("/requests", response_model=RequestOut, status_code=201)
def create_request(
    payload: RequestCreate,
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
) -> RequestOut:
    if not user["pode_solicitar_para_qualquer_orgao"] and payload.org_id not in request_org_ids(user):
        raise HTTPException(status_code=403, detail="acesso negado")

    org = db.execute("SELECT id FROM orgs WHERE id = ? AND ativo = 1", (payload.org_id,)).fetchone()
    if org is None:
        raise HTTPException(status_code=400, detail="orgao invalido")

    unit = db.execute(
        "SELECT id FROM units WHERE id = ? AND org_id = ? AND ativo = 1",
        (payload.unit_id, payload.org_id),
    ).fetchone()
    if unit is None:
        raise HTTPException(status_code=400, detail="unidade invalida para o orgao")

    professional_type = db.execute(
        "SELECT id FROM professional_types WHERE id = ? AND org_id = ? AND ativo = 1",
        (payload.professional_type_id, payload.org_id),
    ).fetchone()
    if professional_type is None:
        raise HTTPException(status_code=400, detail="tipo de profissional invalido para o orgao")

    with db:
        db.execute("BEGIN IMMEDIATE")
        validate_submission(db, payload)
        cursor = db.execute(
            """
            INSERT INTO requests (
                org_id, unit_id, professional_type_id, tipo_conta, tipo_solicitacao,
                nome_completo, nome_social, email, cpf, data_nascimento, matricula,
                cargo, funcao_efetiva, telefone, cbo, inscricao_orgao_classe,
                sexo_biologico, identidade_genero, responsavel_unidade_nome,
                responsavel_email, responsavel_preenchimento,
                nome_responsavel_preenchimento, email_institucional_responsavel,
                declaracao_consentimento, obs, created_by_email
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                payload.org_id,
                payload.unit_id,
                payload.professional_type_id,
                payload.tipo_conta,
                payload.tipo_solicitacao,
                payload.nome_completo,
                payload.nome_social,
                str(payload.email).strip().lower(),
                payload.cpf,
                payload.data_nascimento,
                payload.matricula,
                payload.cargo,
                payload.funcao_efetiva,
                payload.telefone,
                payload.cbo,
                payload.inscricao_orgao_classe,
                payload.sexo_biologico,
                payload.identidade_genero,
                payload.responsavel_unidade_nome,
                payload.responsavel_email,
                payload.responsavel_preenchimento,
                payload.nome_responsavel_preenchimento,
                payload.email_institucional_responsavel,
                int(payload.declaracao_consentimento),
                payload.obs,
                user["email"],
            ),
        )
        request_id = int(cursor.lastrowid)
        if payload.form_version_id is not None:
            db.execute(
                "INSERT INTO request_form_answers (request_id, version_id, answers) VALUES (?, ?, ?)",
                (request_id, payload.form_version_id, json.dumps(payload.respostas_extras, ensure_ascii=False)),
            )
        protocolo = f"PRT-{datetime.now(timezone.utc).year}-{request_id:05d}"
        db.execute("UPDATE requests SET protocolo = ? WHERE id = ?", (protocolo, request_id))
        db.execute(
            """
            INSERT INTO request_events (request_id, tipo, actor_email, origem, depois)
            VALUES (?, 'criada', ?, 'form', ?)
            """,
            (
                request_id,
                user["email"],
                json.dumps(payload.model_dump(mode="json"), ensure_ascii=False),
            ),
        )
        enqueue_sheet_sync(db, org_id=payload.org_id, request_id=request_id, action="append")

    return _fetch(db, request_id, user)


@router.get("/requests", response_model=list[RequestOut])
def list_requests(
    limit: int = Query(default=500, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    user: dict = Depends(get_panel_user),
    db=Depends(get_db),
) -> list[RequestOut]:
    if user["role"] == "admin":
        rows = db.execute(
            f"{_SELECT} ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?",
            (limit, offset),
        ).fetchall()
    else:
        org_ids = sorted(request_org_ids(user))
        conditions = []
        params: list[object] = []
        if user["pode_solicitar_para_qualquer_orgao"]:
            conditions.append("r.created_by_email = ?")
            params.append(user["email"])
        if org_ids:
            placeholders = ", ".join("?" for _ in org_ids)
            conditions.append(f"r.org_id IN ({placeholders})")
            params.extend(org_ids)
        if not conditions:
            return []

        params.extend((limit, offset))
        rows = db.execute(
            f"{_SELECT} WHERE {' OR '.join(conditions)} ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?",
            params,
        ).fetchall()

    return [_record(row, user) for row in rows]


@router.get("/requests/{request_id}", response_model=RequestOut)
def get_request(
    request_id: int,
    user: dict = Depends(get_panel_user),
    db=Depends(get_db),
) -> RequestOut:
    row = db.execute(f"{_SELECT} WHERE r.id = ?", (request_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="solicitacao nao encontrada")

    data = dict(row)
    if not can_access_request(user, data):
        raise HTTPException(status_code=403, detail="acesso negado")
    return _record(row, user)


@router.patch("/requests/{request_id}/status", response_model=RequestOut)
def update_request_status(
    request_id: int,
    payload: StatusUpdate,
    user: dict = Depends(get_panel_user),
    db=Depends(get_db),
) -> RequestOut:
    with db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT * FROM requests WHERE id = ?", (request_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="solicitacao nao encontrada")

        can_complete, can_cancel = _status_permissions(user, row)
        can_administer = user_can_administer_org(user, row["org_id"])
        if payload.status == "FEITO":
            allowed = can_complete
        elif payload.status == "CANCELADO":
            allowed = can_cancel
        else:
            allowed = can_administer
        if not allowed or (not can_administer and any(
            value is not None for value in (payload.obs, payload.feito_por, payload.email_enviado)
        )):
            raise HTTPException(status_code=403, detail="acesso negado")
        if row["status"] == payload.status:
            return _fetch(db, request_id, user)
        if row["status"] not in _OPEN_STATUSES:
            raise HTTPException(status_code=409, detail="A solicitação já foi finalizada.")

        db.execute(
            """
            UPDATE requests
            SET status = ?,
                obs = COALESCE(?, obs),
                feito_por = COALESCE(?, feito_por),
                email_enviado = COALESCE(?, email_enviado),
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE id = ?
            """,
            (
                payload.status,
                payload.obs,
                user["email"],
                payload.email_enviado,
                request_id,
            ),
        )
        if payload.status == "FEITO":
            enqueue_completion_mail(db, row)
        db.execute(
            """
            INSERT INTO request_events (request_id, tipo, actor_email, origem, antes, depois)
            VALUES (?, 'status', ?, 'api', ?, ?)
            """,
            (
                request_id,
                user["email"],
                json.dumps(
                    {
                        "status": row["status"],
                        "obs": row["obs"],
                        "feito_por": row["feito_por"],
                        "email_enviado": row["email_enviado"],
                    },
                    ensure_ascii=False,
                ),
                json.dumps(payload.model_dump(mode="json"), ensure_ascii=False),
            ),
        )
        enqueue_sheet_sync(db, org_id=row["org_id"], request_id=request_id, action="update")

    return _fetch(db, request_id, user)
