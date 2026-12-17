from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import JSONResponse, Response

from ..auth import can_access_request, get_current_user, request_org_ids, require_admin, user_can_administer_org
from ..completion_mail import enqueue_completion_mail
from ..db import get_db
from ..schemas import RequestCreate, RequestEventOut, RequestExportSelection, RequestOut, StatusUpdate
from ..forms import validate_submission

router = APIRouter(tags=["requests"])

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_csv_cell(value: Any) -> Any:
    """Neutraliza Formula/CSV Injection antes de gerar CSV."""
    if not isinstance(value, str) or not value:
        return value
    stripped = value.lstrip(" ")
    if value.startswith(_FORMULA_PREFIXES) or stripped.startswith(_FORMULA_PREFIXES):
        return f"'{value}"
    return value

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
_VALID_STATUSES = {"PENDENTE", "EM_ANDAMENTO", "FEITO", "JA_EXISTENTE", "CANCELADO"}
_ANONYMIZED_EMAIL = "anonimizado@lgpd.local"

_EXPORT_COLUMNS: tuple[tuple[str, str], ...] = (
    ("protocolo", "Protocolo"),
    ("status", "Status"),
    ("carimbo_data_hora", "Carimbo de data/hora"),
    ("org_nome", "Órgão"),
    ("unit_nome", "Unidade"),
    ("professional_type_nome", "Tipo de profissional"),
    ("tipo_conta", "Tipo de conta"),
    ("tipo_solicitacao", "Tipo de solicitação"),
    ("nome_completo", "Nome completo"),
    ("nome_social", "Nome social"),
    ("email", "E-mail"),
    ("cpf", "CPF"),
    ("data_nascimento", "Data de nascimento"),
    ("matricula", "Matrícula"),
    ("cargo", "Cargo"),
    ("funcao_efetiva", "Função efetiva"),
    ("telefone", "Telefone"),
    ("cbo", "CBO"),
    ("inscricao_orgao_classe", "Inscrição órgão de classe"),
    ("sexo_biologico", "Sexo biológico"),
    ("identidade_genero", "Identidade de gênero"),
    ("responsavel_unidade_nome", "Responsável pela unidade"),
    ("responsavel_email", "E-mail do responsável"),
    ("responsavel_preenchimento", "Responsável pelo preenchimento"),
    ("nome_responsavel_preenchimento", "Nome do responsável pelo preenchimento"),
    ("email_institucional_responsavel", "E-mail institucional do responsável"),
    ("obs", "Observações"),
    ("feito_por", "Atendido por"),
    ("email_enviado", "E-mail enviado"),
    ("notificacao_conclusao", "Notificação de conclusão"),
    ("created_by_email", "Solicitado por"),
    ("created_at", "Criado em"),
    ("updated_at", "Atualizado em"),
)


def _build_requests_scope(
    user: dict,
    *,
    org_id: int | None = None,
    status: str | None = None,
    since: str | None = None,
    until: str | None = None,
) -> tuple[str, list[object]] | None:
    clauses: list[str] = []
    params: list[object] = []

    if status is not None:
        normalized_status = status.strip().upper()
        if normalized_status not in _VALID_STATUSES:
            raise HTTPException(status_code=400, detail="status invalido")
        clauses.append("r.status = ?")
        params.append(normalized_status)

    if since is not None and since.strip():
        clauses.append("r.created_at >= ?")
        params.append(since.strip())

    if until is not None and until.strip():
        clauses.append("r.created_at <= ?")
        params.append(until.strip())

    if user["role"] == "admin":
        if org_id is not None:
            clauses.append("r.org_id = ?")
            params.append(org_id)
    else:
        org_ids = sorted(request_org_ids(user))
        if org_id is not None:
            if org_id in org_ids:
                clauses.append("r.org_id = ?")
                params.append(org_id)
            elif user["pode_solicitar_para_qualquer_orgao"]:
                clauses.append("r.org_id = ? AND r.created_by_email = ?")
                params.extend((org_id, user["email"]))
            else:
                raise HTTPException(status_code=403, detail="acesso negado")
        else:
            scope_parts: list[str] = []
            if user["pode_solicitar_para_qualquer_orgao"]:
                scope_parts.append("r.created_by_email = ?")
                params.append(user["email"])
            if org_ids:
                placeholders = ", ".join("?" for _ in org_ids)
                scope_parts.append(f"r.org_id IN ({placeholders})")
                params.extend(org_ids)
            if not scope_parts:
                return None
            clauses.append(f"({' OR '.join(scope_parts)})")

    where_sql = f" WHERE {' AND '.join(clauses)}" if clauses else ""
    return where_sql, params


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

    return _fetch(db, request_id, user)


@router.get("/requests", response_model=list[RequestOut])
def list_requests(
    limit: int = Query(default=2000, ge=1, le=5000),
    offset: int = Query(default=0, ge=0),
    org_id: int | None = Query(default=None, ge=1),
    status: str | None = Query(default=None),
    since: str | None = Query(default=None),
    until: str | None = Query(default=None),
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
) -> list[RequestOut]:
    scope = _build_requests_scope(user, org_id=org_id, status=status, since=since, until=until)
    if scope is None:
        return []
    where_sql, params = scope
    params.extend((limit, offset))
    rows = db.execute(
        f"{_SELECT}{where_sql} ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?",
        params,
    ).fetchall()
    return [_record(row, user) for row in rows]


@router.get("/requests/export")
def export_requests(
    export_format: Literal["csv", "json"] = Query(default="csv", alias="format"),
    org_id: int | None = Query(default=None, ge=1),
    status: str | None = Query(default=None),
    since: str | None = Query(default=None),
    until: str | None = Query(default=None),
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
) -> Response:
    return _export_requests(db, user, export_format, org_id=org_id, status=status, since=since, until=until)


@router.post("/requests/export")
def export_selected_requests(
    selection: RequestExportSelection,
    export_format: Literal["csv", "json"] = Query(default="csv", alias="format"),
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
) -> Response:
    return _export_requests(
        db, user, export_format, org_id=selection.org_id, status=selection.status,
        since=selection.since, until=selection.until, request_ids=selection.request_ids,
    )


def _export_requests(
    db, user: dict, export_format: str, *, org_id: int | None, status: str | None,
    since: str | None, until: str | None, request_ids: list[int] | None = None,
) -> Response:
    scope = _build_requests_scope(user, org_id=org_id, status=status, since=since, until=until)
    if scope is None:
        records: list[RequestOut] = []
    else:
        where_sql, params = scope
        if request_ids is not None:
            where_sql = f"{where_sql} AND" if where_sql else " WHERE"
            where_sql += " r.id IN (SELECT value FROM json_each(?))"
            params.append(json.dumps(request_ids))
        rows = db.execute(
            f"{_SELECT}{where_sql} ORDER BY r.created_at DESC, r.id DESC",
            params,
        ).fetchall()
        records = [_record(row, user) for row in rows]

    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%SZ")
    with db:
        db.execute(
            """
            INSERT INTO export_audit_logs (
              actor_email, export_format, org_id, status_filter, since_filter, until_filter, record_count
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user["email"],
                export_format,
                org_id,
                status.strip().upper() if status else None,
                since.strip() if since else None,
                until.strip() if until else None,
                len(records),
            ),
        )
    headers = {"Cache-Control": "no-store"}

    if export_format == "json":
        payload = [record.model_dump(mode="json") for record in records]
        return JSONResponse(
            content=payload,
            headers={
                **headers,
                "Content-Disposition": f'attachment; filename="solicitacoes-{stamp}.json"',
            },
        )

    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow([label for _, label in _EXPORT_COLUMNS] + ["Respostas extras"])
    for record in records:
        data = record.model_dump(mode="json")
        extras = "; ".join(
            f"{item['label']}: {item['value']}"
            for item in data.get("respostas_extras", [])
        )
        row_values = [
            sanitize_csv_cell("" if data.get(field) is None else str(data.get(field)))
            for field, _ in _EXPORT_COLUMNS
        ]
        row_values.append(sanitize_csv_cell(extras))
        writer.writerow(row_values)

    csv_bytes = ("\ufeff" + buffer.getvalue()).encode("utf-8")
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={
            **headers,
            "Content-Disposition": f'attachment; filename="solicitacoes-{stamp}.csv"',
        },
    )


@router.get("/requests/{request_id}", response_model=RequestOut)
def get_request(
    request_id: int,
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
) -> RequestOut:
    row = db.execute(f"{_SELECT} WHERE r.id = ?", (request_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="solicitacao nao encontrada")

    data = dict(row)
    if not can_access_request(user, data):
        raise HTTPException(status_code=403, detail="acesso negado")
    return _record(row, user)


@router.get("/requests/{request_id}/events", response_model=list[RequestEventOut])
def list_request_events(
    request_id: int,
    user: dict = Depends(get_current_user),
    db=Depends(get_db),
) -> list[dict]:
    row = db.execute("SELECT id, org_id, created_by_email FROM requests WHERE id = ?", (request_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="solicitacao nao encontrada")
    if not can_access_request(user, dict(row)):
        raise HTTPException(status_code=403, detail="acesso negado")
    events = db.execute(
        """
        SELECT id, tipo, actor_email, origem, antes, depois, created_at
        FROM request_events
        WHERE request_id = ?
        ORDER BY id DESC
        """,
        (request_id,),
    ).fetchall()
    return [dict(event) for event in events]


@router.patch("/requests/{request_id}/status", response_model=RequestOut)
def update_request_status(
    request_id: int,
    payload: StatusUpdate,
    user: dict = Depends(get_current_user),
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
        if row["status"] == payload.status and payload.obs is None and payload.email_enviado is None:
            return _fetch(db, request_id, user)
        if row["status"] not in _OPEN_STATUSES and row["status"] != payload.status:
            raise HTTPException(status_code=409, detail="A solicitação já foi finalizada.")

        next_feito_por = (
            user["email"]
            if can_complete and row["status"] != payload.status
            else row["feito_por"]
        )
        db.execute(
            """
            UPDATE requests
            SET status = ?,
                obs = COALESCE(?, obs),
                feito_por = ?,
                email_enviado = COALESCE(?, email_enviado),
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE id = ?
            """,
            (
                payload.status,
                payload.obs,
                next_feito_por,
                payload.email_enviado,
                request_id,
            ),
        )
        if payload.status == "FEITO" and row["status"] != "FEITO" and row["email"] != _ANONYMIZED_EMAIL:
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

    return _fetch(db, request_id, user)


def _event_status_only(raw: str | None) -> str | None:
    if not raw:
        return None
    try:
        data = json.loads(raw)
    except (ValueError, RecursionError):
        return None
    status = data.get("status") if isinstance(data, dict) else None
    if isinstance(status, str) and status in _VALID_STATUSES:
        return json.dumps({"status": status})
    return None


@router.post("/requests/{request_id}/anonymize", response_model=RequestOut)
def anonymize_request(
    request_id: int,
    user: dict = Depends(require_admin),
    db=Depends(get_db),
) -> RequestOut:
    """Anonimiza os dados pessoais (PII) de uma solicitação preservando protocolo e métricas (LGPD Art. 18)."""
    with db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT id, status FROM requests WHERE id = ?", (request_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="solicitacao nao encontrada")
        # A notificação já reservada pode estar em trânsito fora da transação do SQLite.
        if db.execute(
            "SELECT 1 FROM request_completion_mail WHERE request_id = ? AND status = 'sending' LIMIT 1",
            (request_id,),
        ).fetchone():
            raise HTTPException(status_code=409, detail="Há um envio em andamento. Tente anonimizar novamente após o envio.")
        db.execute(
            """
            UPDATE requests
            SET nome_completo = '[ANONIMIZADO]',
                nome_social = NULL,
                email = ?,
                cpf = NULL,
                data_nascimento = NULL,
                matricula = NULL,
                cargo = NULL,
                funcao_efetiva = NULL,
                telefone = NULL,
                cbo = NULL,
                inscricao_orgao_classe = NULL,
                sexo_biologico = NULL,
                identidade_genero = NULL,
                responsavel_unidade_nome = NULL,
                responsavel_email = NULL,
                responsavel_preenchimento = NULL,
                nome_responsavel_preenchimento = NULL,
                email_institucional_responsavel = NULL,
                obs = NULL,
                feito_por = NULL,
                email_enviado = NULL,
                created_by_email = '',
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
            WHERE id = ?
            """,
            (_ANONYMIZED_EMAIL, request_id),
        )
        db.execute("DELETE FROM request_form_answers WHERE request_id = ?", (request_id,))
        db.execute("DELETE FROM request_completion_mail WHERE request_id = ?", (request_id,))
        history = db.execute(
            "SELECT id, antes, depois FROM request_events WHERE request_id = ? AND tipo <> 'lgpd_anonymize'",
            (request_id,),
        ).fetchall()
        db.executemany(
            "UPDATE request_events SET actor_email = NULL, antes = ?, depois = ? WHERE id = ?",
            [(_event_status_only(event["antes"]), _event_status_only(event["depois"]), event["id"]) for event in history],
        )
        db.execute(
            """
            INSERT INTO request_events (request_id, tipo, actor_email, origem, antes, depois)
            VALUES (?, 'lgpd_anonymize', ?, 'api', ?, ?)
            """,
            (
                request_id,
                user["email"],
                json.dumps({"status": row["status"]}, ensure_ascii=False),
                json.dumps({"status": row["status"], "anonimizado": True}, ensure_ascii=False),
            ),
        )
    return _fetch(db, request_id, user)
