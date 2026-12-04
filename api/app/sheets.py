from __future__ import annotations

import sqlite3
from typing import Any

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
    """Registra a operação de espelhamento na planilha do órgão.

    O worker do Apps Script (F4) consome esta fila. Nesta fase a linha fica
    pendente; nada é enviado ao Google ainda.
    """
    connection.execute(
        "INSERT INTO sheet_sync (org_id, request_id, action, status) VALUES (?, ?, ?, 'pending')",
        (org_id, request_id, action),
    )
