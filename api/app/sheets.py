from __future__ import annotations

import sqlite3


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
