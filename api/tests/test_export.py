from __future__ import annotations

import csv
import io
from contextlib import closing

from fastapi.testclient import TestClient

from app.auth import create_session
from app.config import get_settings
from app.db import connect


def _setup_org_catalog(
    client: TestClient, *, nome: str, sigla: str, headers: dict[str, str] | None = None,
) -> tuple[int, int, int]:
    org = client.post("/admin/orgs", json={"nome": nome, "sigla": sigla}, headers=headers)
    assert org.status_code == 201, org.text
    org_id = org.json()["id"]

    unit = client.post(f"/admin/orgs/{org_id}/units", json={"nome": f"Unidade {sigla}"}, headers=headers)
    assert unit.status_code == 201, unit.text
    unit_id = unit.json()["id"]

    prof = client.post(f"/admin/orgs/{org_id}/professional-types", json={"nome": f"Técnico {sigla}"}, headers=headers)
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
        org1, u1, p1 = _setup_org_catalog(client, nome="Secretaria A", sigla="SECA", headers=master_headers)
        org2, u2, p2 = _setup_org_catalog(client, nome="Secretaria B", sigla="SECB", headers=master_headers)

        maria_request = _create_request(
            client,
            org_id=org1,
            unit_id=u1,
            prof_id=p1,
            nome_completo="Maria Souza",
            obs="=CMD|' /C calc'!A0",
            headers=master_headers,
        )
        joao_request = _create_request(
            client,
            org_id=org2,
            unit_id=u2,
            prof_id=p2,
            nome_completo="João Lima",
            obs="Normal",
            headers=master_headers,
        )

        add_org_admin = client.post(
            f"/admin/orgs/{org1}/administradores",
            json={"email": "admin.org-a@prefeitura.rio"},
            headers=master_headers,
        )
        assert add_org_admin.status_code == 200, add_org_admin.text

        with closing(connect()) as db:
            with db:
                org_admin_id = db.execute(
                    "SELECT id FROM users WHERE email = 'admin.org-a@prefeitura.rio'"
                ).fetchone()["id"]
                org_admin_token, _ = create_session(db, org_admin_id, verified=True)

        org_admin_headers = {"Authorization": f"Bearer {org_admin_token}"}

        csv_res = client.get("/requests/export?format=csv", headers=master_headers)
        assert csv_res.status_code == 200
        assert csv_res.headers["content-type"].startswith("text/csv")
        assert csv_res.content.startswith(b"\xef\xbb\xbf")
        rows = list(csv.DictReader(io.StringIO(csv_res.content.decode("utf-8-sig"))))
        assert len(rows) == 2
        maria = next(row for row in rows if row["Nome completo"] == "Maria Souza")
        assert maria["Observações"] == "'=CMD|' /C calc'!A0"

        org_admin_json = client.get("/requests/export?format=json", headers=org_admin_headers)
        assert org_admin_json.status_code == 200
        assert [item["nome_completo"] for item in org_admin_json.json()] == ["Maria Souza"]

        outside_scope = client.get(f"/requests/export?format=json&org_id={org2}", headers=org_admin_headers)
        assert outside_scope.status_code == 200
        assert outside_scope.json() == []

        selected = client.post(
            "/requests/export?format=csv",
            json={"request_ids": [maria_request["id"]], "org_id": org1},
            headers=master_headers,
        )
        assert selected.status_code == 200
        assert list(csv.DictReader(io.StringIO(selected.content.decode("utf-8-sig")))) == [maria]
        selected_json = client.post(
            "/requests/export?format=json",
            json={"request_ids": [maria_request["id"], joao_request["id"]]},
            headers=org_admin_headers,
        )
        assert selected_json.status_code == 200
        assert [item["id"] for item in selected_json.json()] == [maria_request["id"]]
        empty_selection = client.post("/requests/export?format=json", json={"request_ids": []}, headers=master_headers)
        assert empty_selection.status_code == 200
        assert empty_selection.json() == []
        full_scoped = client.post(
            "/requests/export?format=json",
            json={"request_ids": None, "org_id": org1},
            headers=master_headers,
        )
        assert full_scoped.status_code == 200
        assert [item["id"] for item in full_scoped.json()] == [maria_request["id"]]


def test_cors_preflight_allows_configured_origin_and_blocks_unknown_origin(tmp_path, monkeypatch):
    allowed_origin = "https://smas.enzostana.space"
    monkeypatch.setenv("CADASTRO_DB", str(tmp_path / "cors.sqlite"))
    monkeypatch.setenv("CADASTRO_NOAUTH", "1")
    monkeypatch.setenv("CADASTRO_CORS_ORIGINS", allowed_origin)
    monkeypatch.setenv("CADASTRO_RATE_LIMIT_PER_MINUTE", "0")
    monkeypatch.setenv("CADASTRO_WRITE_RATE_LIMIT_PER_MINUTE", "0")
    get_settings.cache_clear()

    from app.main import create_app

    with TestClient(create_app()) as client:
        allowed = client.options(
            "/orgs",
            headers={
                "Origin": allowed_origin,
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "Authorization, Content-Type",
            },
        )
        assert allowed.status_code == 200
        assert allowed.headers.get("access-control-allow-origin") == allowed_origin

        blocked = client.options(
            "/orgs",
            headers={
                "Origin": "https://origem-nao-autorizada.example",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert blocked.headers.get("access-control-allow-origin") is None
