from __future__ import annotations

import asyncio
import json
import logging
import sqlite3
import time
import urllib.error
import urllib.request
from contextlib import closing
from typing import Any

from .completion_mail import _open_webhook, _sign_webhook_body
from .config import Settings
from .db import connect

logger = logging.getLogger(__name__)
RETRY_DELAYS = (30, 120, 600, 1800)
STALE_AFTER = 600

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_sheet_cell(value: Any) -> Any:
    """Neutraliza Formula/CSV Injection antes de gravar em Google Sheets ou CSV."""
    if not isinstance(value, str) or not value:
        return value
    stripped = value.lstrip(" ")
    if value.startswith(_FORMULA_PREFIXES) or stripped.startswith(_FORMULA_PREFIXES):
        return f"'{value}"
    return value


def enqueue_sheet_sync(
    connection: sqlite3.Connection,
    *,
    org_id: int,
    request_id: int,
    action: str,
) -> None:
    """Registra a operação de espelhamento na planilha do órgão."""
    connection.execute(
        "INSERT INTO sheet_sync (org_id, request_id, action, status) VALUES (?, ?, ?, 'pending')",
        (org_id, request_id, action),
    )


def _claim(db: sqlite3.Connection, now: int) -> sqlite3.Row | None:
    with db:
        db.execute("BEGIN IMMEDIATE")
        db.execute(
            """UPDATE sheet_sync
               SET status = 'pending',
                   claimed_at = NULL,
                   available_at = ?,
                   last_error = COALESCE(last_error, 'execucao interrompida; reenfileirado'),
                   updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
               WHERE status = 'sending' AND claimed_at <= ?""",
            (now, now - STALE_AFTER),
        )
        item = db.execute(
            """SELECT s.id AS sync_id, s.org_id, s.request_id, s.action, s.attempts,
                      o.slug AS org_slug, o.nome AS org_nome, o.sigla AS org_sigla, o.sheet_id,
                      r.protocolo, r.status AS request_status, r.carimbo_data_hora,
                      r.tipo_conta, r.tipo_solicitacao, r.nome_completo, r.nome_social,
                      r.email, r.cpf, r.data_nascimento, r.matricula, r.cargo,
                      r.funcao_efetiva, r.telefone, r.cbo, r.inscricao_orgao_classe,
                      r.sexo_biologico, r.identidade_genero, r.responsavel_unidade_nome,
                      r.responsavel_email, r.responsavel_preenchimento,
                      r.nome_responsavel_preenchimento, r.email_institucional_responsavel,
                      r.obs, r.feito_por, r.email_enviado, r.created_by_email,
                      r.created_at, r.updated_at,
                      u.nome AS unit_nome, p.nome AS professional_type_nome,
                      a.answers AS form_answers, v.questions AS form_questions
               FROM sheet_sync s
               JOIN orgs o ON o.id = s.org_id
               LEFT JOIN requests r ON r.id = s.request_id
               LEFT JOIN units u ON u.id = r.unit_id
               LEFT JOIN professional_types p ON p.id = r.professional_type_id
               LEFT JOIN request_form_answers a ON a.request_id = r.id
               LEFT JOIN form_versions v ON v.id = a.version_id
               WHERE s.status = 'pending' AND s.available_at <= ?
               ORDER BY s.available_at, s.id
               LIMIT 1""",
            (now,),
        ).fetchone()
        if item is not None:
            db.execute(
                """UPDATE sheet_sync
                   SET status = 'sending',
                       claimed_at = ?,
                       attempts = attempts + 1,
                       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                   WHERE id = ?""",
                (now, item["sync_id"]),
            )
        return item


def _format_extra_answers(item: sqlite3.Row) -> str:
    if not item["form_answers"] or not item["form_questions"]:
        return ""
    try:
        answers = json.loads(item["form_answers"])
        questions = json.loads(item["form_questions"])
    except json.JSONDecodeError:
        return ""
    parts = [
        f"{question['label']}: {answers[question['id']]}"
        for question in questions
        if isinstance(question, dict) and question.get("id") in answers
    ]
    return "; ".join(parts)


def _clean_text(value: Any) -> str:
    if value is None:
        return ""
    return str(sanitize_sheet_cell(str(value)))


def _build_webhook_payload(item: sqlite3.Row) -> dict[str, object]:
    record = {
        "protocolo": _clean_text(item["protocolo"]),
        "status": _clean_text(item["request_status"]),
        "carimbo_data_hora": _clean_text(item["carimbo_data_hora"]),
        "org_nome": _clean_text(item["org_nome"]),
        "unit_nome": _clean_text(item["unit_nome"]),
        "professional_type_nome": _clean_text(item["professional_type_nome"]),
        "tipo_conta": _clean_text(item["tipo_conta"]),
        "tipo_solicitacao": _clean_text(item["tipo_solicitacao"]),
        "nome_completo": _clean_text(item["nome_completo"]),
        "nome_social": _clean_text(item["nome_social"]),
        "email": _clean_text(item["email"]),
        "cpf": _clean_text(item["cpf"]),
        "data_nascimento": _clean_text(item["data_nascimento"]),
        "matricula": _clean_text(item["matricula"]),
        "cargo": _clean_text(item["cargo"]),
        "funcao_efetiva": _clean_text(item["funcao_efetiva"]),
        "telefone": _clean_text(item["telefone"]),
        "cbo": _clean_text(item["cbo"]),
        "inscricao_orgao_classe": _clean_text(item["inscricao_orgao_classe"]),
        "sexo_biologico": _clean_text(item["sexo_biologico"]),
        "identidade_genero": _clean_text(item["identidade_genero"]),
        "responsavel_unidade_nome": _clean_text(item["responsavel_unidade_nome"]),
        "responsavel_email": _clean_text(item["responsavel_email"]),
        "responsavel_preenchimento": _clean_text(item["responsavel_preenchimento"]),
        "nome_responsavel_preenchimento": _clean_text(item["nome_responsavel_preenchimento"]),
        "email_institucional_responsavel": _clean_text(item["email_institucional_responsavel"]),
        "obs": _clean_text(item["obs"]),
        "feito_por": _clean_text(item["feito_por"]),
        "email_enviado": _clean_text(item["email_enviado"]),
        "created_by_email": _clean_text(item["created_by_email"]),
        "created_at": _clean_text(item["created_at"]),
        "updated_at": _clean_text(item["updated_at"]),
        "respostas_extras": _clean_text(_format_extra_answers(item)),
    }
    return {
        "ts": int(time.time()),
        "action": str(item["action"]),
        "sheet_id": str(item["sheet_id"]).strip(),
        "org_slug": str(item["org_slug"]),
        "protocolo": str(item["protocolo"]),
        "record": record,
    }


def _webhook_sync_result(settings: Settings, item: sqlite3.Row) -> tuple[str, str | None]:
    sheet_id = (item["sheet_id"] or "").strip()
    if not sheet_id:
        return "skipped", "orgao sem sheet_id configurado"
    if not item["protocolo"]:
        return "skipped", "solicitacao ausente"

    request_body = _sign_webhook_body(_build_webhook_payload(item), settings.sheets_webhook_secret)
    request = urllib.request.Request(
        settings.sheets_webhook_url,
        data=request_body,
        headers={
            "Content-Type": "application/json; charset=utf-8",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with _open_webhook(request, prefer_ipv4=settings.prefer_ipv4, timeout=20) as response:
            status_code = getattr(response, "status", 200)
            raw = response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as error:
        if error.code == 429 or 500 <= error.code < 600:
            return "pending", f"http_{error.code}"
        logger.warning("Ponte de planilhas Apps Script retornou HTTP %s", error.code)
        return "error", f"http_{error.code}"
    except (urllib.error.URLError, TimeoutError, OSError):
        return "pending", "erro_rede_ou_timeout"

    if status_code != 200:
        if status_code == 429 or 500 <= status_code < 600:
            return "pending", f"http_{status_code}"
        return "error", f"http_{status_code}"

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        logger.warning("Resposta não-JSON da ponte de planilhas Apps Script")
        return "error", "resposta_nao_json"

    if isinstance(data, dict) and data.get("ok") is True:
        return "done", None
    if isinstance(data, dict) and data.get("retryable") is True:
        return "pending", str(data.get("error") or "retryable_error")
    error_code = str(data.get("error") or "resposta_invalida") if isinstance(data, dict) else "resposta_invalida"
    logger.warning("Ponte de planilhas recusou sincronização (erro=%s)", error_code)
    return "error", error_code


def sync_next(settings: Settings) -> bool:
    now = int(time.time())
    with closing(connect()) as db:
        item = _claim(db, now)
        if item is None:
            return False
        status, error_msg = _webhook_sync_result(settings, item)
        next_attempt = 0
        if status == "pending":
            retries = int(item["attempts"])
            if retries < len(RETRY_DELAYS):
                next_attempt = int(time.time()) + RETRY_DELAYS[retries]
            else:
                status = "error"
        with db:
            db.execute(
                """UPDATE sheet_sync
                   SET status = ?,
                       available_at = ?,
                       claimed_at = NULL,
                       last_error = ?,
                       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
                   WHERE id = ? AND status = 'sending' AND claimed_at = ?""",
                (status, next_attempt, error_msg, item["sync_id"], now),
            )
    return True


async def run_sheet_sync(settings: Settings, stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            if await asyncio.to_thread(sync_next, settings):
                continue
        except sqlite3.Error:
            logger.error("Falha ao processar fila sheet_sync")
        try:
            await asyncio.wait_for(stop.wait(), timeout=5)
        except TimeoutError:
            pass
