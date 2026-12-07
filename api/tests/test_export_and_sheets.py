from __future__ import annotations

import base64
import csv
import hashlib
import hmac
import io
import json
from contextlib import closing

import pytest
from fastapi.testclient import TestClient

from app.auth import create_session
from app.config import get_settings
from app.db import connect
from app.sheets import sync_next


def _setup_org_catalog(client: TestClient, *, nome: str, sigla: str, sheet_id: str | None = None) -> tuple[int, int, int]:
    org = client.post(
        "/admin/orgs",
        json={"nome": nome, "sigla": sigla, "sheet_id": sheet_id},
    )
    assert org.status_code == 201, org.text
    org_id = org.json()["id"]

    unit = client.post(f"/admin/orgs/{org_id}/units", json={"nome": f"Unidade {sigla}"})
    assert unit.status_code == 201, unit.text
    unit_id = unit.json()["id"]

    prof = client.post(f"/admin/orgs/{org_id}/professional-types", json={"nome": f"Técnico {sigla}"})
    assert prof.status_code == 201, prof.text
    prof_id = prof.json()["id"]
    return org_id, unit_id, prof_id


def _create_request(
    client: TestClient,
    *,
    org_id: int,
    unit_id: int,
    prof_id: int,
    nome_completo: str = "Ana Silva",
    obs: str | None = None,
    headers: dict[str, str] | None = None,
) -> dict:
    response = client.post(
        "/requests",
        json={
            "org_id": org_id,
            "unit_id": unit_id,
            "professional_type_id": prof_id,
            "tipo_solicitacao": "Cadastro",
            "nome_completo": nome_completo,
            "email": "ana.silva@prefeitura.rio",
            "obs": obs,
        },
        headers=headers or {},
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_list_requests_supports_large_limit_and_filters(client):
    org1, u1, p1 = _setup_org_catalog(client, nome="Órgão Um", sigla="ORG1")
    org2, u2, p2 = _setup_org_catalog(client, nome="Órgão Dois", sigla="ORG2")

    r1 = _create_request(client, org_id=org1, unit_id=u1, prof_id=p1, nome_completo="Servidor Um")
    r2 = _create_request(client, org_id=org2, unit_id=u2, prof_id=p2, nome_completo="Servidor Dois")

    patch = client.patch(f"/requests/{r1['id']}/status", json={"status": "FEITO"})
    assert patch.status_code == 200

    # Aceita limit > 500 (ex.: 2000) e filtros por org_id e status
    res_all = client.get("/requests?limit=2000")
    assert res_all.status_code == 200
    assert len(res_all.json()) == 2

    res_org1 = client.get(f"/requests?org_id={org1}&status=FEITO")
    assert res_org1.status_code == 200
    assert [item["id"] for item in res_org1.json()] == [r1["id"]]

    res_org2 = client.get(f"/requests?org_id={org2}&status=PENDENTE")
    assert res_org2.status_code == 200
    assert [item["id"] for item in res_org2.json()] == [r2["id"]]

    res_bad = client.get("/requests?status=INEXISTENTE")
    assert res_bad.status_code == 400


def test_export_csv_sanitizes_formulas_and_enforces_rbac(tmp_path, monkeypatch):
    monkeypatch.setenv("CADASTRO_DB", str(tmp_path / "export.sqlite"))
    monkeypatch.setenv("CADASTRO_NOAUTH", "0")
    monkeypatch.setenv("CADASTRO_EMAIL_LOGIN", "0")
    monkeypatch.setenv("CADASTRO_GOOGLE_CLIENT_ID", "test-client")
    monkeypatch.setenv("CADASTRO_BOOTSTRAP_ADMIN", "master@prefeitura.rio")
    monkeypatch.setenv("CADASTRO_RATE_LIMIT_PER_MINUTE", "0")
    monkeypatch.setenv("CADASTRO_WRITE_RATE_LIMIT_PER_MINUTE", "0")
    get_settings.cache_clear()

    from app.main import create_app

    with TestClient(create_app()) as client:
        with closing(connect()) as db:
            with db:
                db.execute("INSERT INTO users (email, nome, role) VALUES ('master@prefeitura.rio', 'Master', 'admin')")
                master_id = db.execute("SELECT id FROM users WHERE email = 'master@prefeitura.rio'").fetchone()["id"]
                master_token, _ = create_session(db, master_id, verified=True)

        master_headers = {"Authorization": f"Bearer {master_token}"}
        org1, u1, p1 = _setup_org_catalog(client, nome="Secretaria A", sigla="SECA")
        org2, u2, p2 = _setup_org_catalog(client, nome="Secretaria B", sigla="SECB")

        _create_request(
            client,
            org_id=org1,
            unit_id=u1,
            prof_id=p1,
            nome_completo="Maria Souza",
            obs="=CMD|' /C calc'!A0",
            headers=master_headers,
        )
        _create_request(
            client,
            org_id=org2,
            unit_id=u2,
            prof_id=p2,
            nome_completo="João Lima",
            obs="Normal",
            headers=master_headers,
        )

        # Vincula gestor exclusivamente à Secretaria A
        add_gestor = client.post(
            f"/admin/orgs/{org1}/gestores",
            json={"email": "gestor.a@prefeitura.rio"},
            headers=master_headers,
        )
        assert add_gestor.status_code == 200, add_gestor.text

        with closing(connect()) as db:
            with db:
                gestor_id = db.execute(
                    "SELECT id FROM users WHERE email = 'gestor.a@prefeitura.rio'"
                ).fetchone()["id"]
                gestor_token, _ = create_session(db, gestor_id, verified=True)

        gestor_headers = {"Authorization": f"Bearer {gestor_token}"}

        # Master exporta CSV e vê os 2 órgãos com fórmula neutralizada
        csv_res = client.get("/requests/export?format=csv", headers=master_headers)
        assert csv_res.status_code == 200
        assert csv_res.headers["content-type"].startswith("text/csv")
        assert csv_res.content.startswith(b"\xef\xbb\xbf")
        rows = list(csv.DictReader(io.StringIO(csv_res.content.decode("utf-8-sig"))))
        assert len(rows) == 2
        maria = next(row for row in rows if row["Nome completo"] == "Maria Souza")
        assert maria["Observações"] == "'=CMD|' /C calc'!A0"

        # Gestor da Secretaria A vê apenas Secretaria A no export JSON e toma 403 na Secretaria B
        gestor_json = client.get("/requests/export?format=json", headers=gestor_headers)
        assert gestor_json.status_code == 200
        assert [item["nome_completo"] for item in gestor_json.json()] == ["Maria Souza"]

        forbidden = client.get(f"/requests/export?format=csv&org_id={org2}", headers=gestor_headers)
        assert forbidden.status_code == 403


class _FakeWebhookResponse:
    def __init__(self, payload: dict, status: int = 200):
        self._body = json.dumps(payload).encode("utf-8")
        self.status = status

    def read(self) -> bytes:
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def test_sheet_sync_worker_signs_hmac_skips_missing_sheet_and_supports_retry_and_backfill(
    tmp_path, monkeypatch
):
    secret = "segredo-planilhas-teste-123"
    monkeypatch.setenv("CADASTRO_DB", str(tmp_path / "sheets.sqlite"))
    monkeypatch.setenv("CADASTRO_NOAUTH", "1")
    monkeypatch.setenv("CADASTRO_DEV_EMAIL", "admin@prefeitura.rio")
    monkeypatch.setenv("CADASTRO_BOOTSTRAP_ADMIN", "admin@prefeitura.rio")
    monkeypatch.setenv("CADASTRO_GOOGLE_CLIENT_ID", "test-client")
    monkeypatch.setenv("CADASTRO_RATE_LIMIT_PER_MINUTE", "0")
    monkeypatch.setenv("CADASTRO_WRITE_RATE_LIMIT_PER_MINUTE", "0")
    monkeypatch.setenv("CADASTRO_SHEETS_ENABLED", "0")
    monkeypatch.setenv("CADASTRO_SHEETS_WEBHOOK_URL", "https://script.google.com/macros/s/fake/exec")
    monkeypatch.setenv("CADASTRO_SHEETS_WEBHOOK_SECRET", secret)
    get_settings.cache_clear()

    from app.main import create_app

    captured: list[dict] = []

    def fake_open_webhook(request, *, prefer_ipv4: bool, timeout: float):
        envelope = json.loads(request.data.decode("utf-8"))
        payload_b64 = envelope["payload"]
        sig = envelope["sig"]
        expected = base64.urlsafe_b64encode(
            hmac.new(secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).digest()
        ).rstrip(b"=").decode("ascii")
        assert sig == expected
        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        decoded = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
        captured.append(decoded)
        return _FakeWebhookResponse({"ok": True})

    monkeypatch.setattr("app.sheets._open_webhook", fake_open_webhook)

    with TestClient(create_app()) as client:
        org_with_sheet, u1, p1 = _setup_org_catalog(
            client, nome="Órgão Com Planilha", sigla="OCP", sheet_id="sheet-abc-123"
        )
        org_without_sheet, u2, p2 = _setup_org_catalog(
            client, nome="Órgão Sem Planilha", sigla="OSP", sheet_id=None
        )

        r1 = _create_request(
            client,
            org_id=org_with_sheet,
            unit_id=u1,
            prof_id=p1,
            nome_completo="Carla Dias",
            obs="+12345",
        )
        _create_request(
            client,
            org_id=org_without_sheet,
            unit_id=u2,
            prof_id=p2,
            nome_completo="Pedro Alves",
        )

        settings = get_settings()
        assert sync_next(settings) is True
        assert sync_next(settings) is True
        assert sync_next(settings) is False

        # Apenas o órgão com sheet_id foi enviado ao Apps Script com célula sanitizada
        assert len(captured) == 1
        assert captured[0]["sheet_id"] == "sheet-abc-123"
        assert captured[0]["protocolo"] == r1["protocolo"]
        assert captured[0]["action"] == "append"
        assert captured[0]["record"]["obs"] == "'+12345"

        # Consulta fila administrativa
        queue_res = client.get("/admin/sheet-sync")
        assert queue_res.status_code == 200
        statuses = {item["org_id"]: item["status"] for item in queue_res.json()}
        assert statuses[org_with_sheet] == "done"
        assert statuses[org_without_sheet] == "skipped"

        # Configura sheet_id no segundo órgão e dispara backfill
        patch_org = client.patch(f"/admin/orgs/{org_without_sheet}", json={"sheet_id": "sheet-xyz-999"})
        assert patch_org.status_code == 200

        backfill = client.post(f"/admin/orgs/{org_without_sheet}/sheet-sync/backfill")
        assert backfill.status_code == 200
        assert backfill.json()["enqueued"] == 1

        assert sync_next(settings) is True
        assert len(captured) == 2
        assert captured[1]["sheet_id"] == "sheet-xyz-999"

        # Testa retry manual de um item
        first_sync_id = queue_res.json()[0]["id"]
        retry = client.post(f"/admin/sheet-sync/{first_sync_id}/retry")
        assert retry.status_code == 200
        assert retry.json()["ok"] is True


def test_sheets_security_settings_validation(tmp_path, monkeypatch):
    monkeypatch.setenv("CADASTRO_DB", str(tmp_path / "sec.sqlite"))
    monkeypatch.setenv("CADASTRO_NOAUTH", "1")
    monkeypatch.setenv("CADASTRO_SHEETS_ENABLED", "1")
    monkeypatch.setenv("CADASTRO_SHEETS_WEBHOOK_URL", "")
    monkeypatch.setenv("CADASTRO_SHEETS_WEBHOOK_SECRET", "")
    get_settings.cache_clear()

    from app.main import create_app

    with pytest.raises(RuntimeError, match="CADASTRO_SHEETS_WEBHOOK_URL"):
        create_app()

    monkeypatch.setenv("CADASTRO_ENV", "production")
    monkeypatch.setenv("CADASTRO_NOAUTH", "0")
    monkeypatch.setenv("CADASTRO_GOOGLE_CLIENT_ID", "client-id")
    monkeypatch.setenv("CADASTRO_SHEETS_WEBHOOK_URL", "http://127.0.0.1:9999/webhook")
    monkeypatch.setenv("CADASTRO_SHEETS_WEBHOOK_SECRET", "secret")
    get_settings.cache_clear()

    with pytest.raises(RuntimeError, match="HTTPS"):
        create_app()
