from __future__ import annotations

from fastapi.testclient import TestClient

ADMIN_EMAIL = "admin@prefeitura.rio"


def _create_catalog(client, slug="smas", nome="SMAS"):
    org = client.post("/admin/orgs", json={"slug": slug, "nome": nome, "sigla": nome})
    assert org.status_code == 201, org.text
    org_id = org.json()["id"]

    unit = client.post(
        f"/admin/orgs/{org_id}/units",
        json={"nome": "CT Teste", "ordem": 1},
    )
    assert unit.status_code == 201, unit.text

    professional_type = client.post(
        f"/admin/orgs/{org_id}/professional-types",
        json={"nome": "Assistente Social"},
    )
    assert professional_type.status_code == 201, professional_type.text

    return org_id, unit.json()["id"], professional_type.json()["id"]


def _payload(org_id: int, unit_id: int, type_id: int) -> dict:
    return {
        "org_id": org_id,
        "unit_id": unit_id,
        "professional_type_id": type_id,
        "tipo_solicitacao": "Cadastro",
        "nome_completo": "Maria da Silva",
        "nome_social": "Maria Silva",
        "email": "maria@example.com",
        "cpf": "12345678901",
        "declaracao_consentimento": True,
    }


def _client_as(monkeypatch, email: str) -> TestClient:
    monkeypatch.setenv("CADASTRO_DEV_EMAIL", email)
    from app.config import get_settings

    get_settings.cache_clear()

    from app.main import create_app

    return TestClient(create_app())


def _restore_admin(monkeypatch) -> None:
    monkeypatch.setenv("CADASTRO_DEV_EMAIL", ADMIN_EMAIL)
    from app.config import get_settings

    get_settings.cache_clear()


def test_full_request_flow(client):
    me = client.get("/me")
    assert me.status_code == 200
    assert me.json()["role"] == "admin"

    org_id, unit_id, type_id = _create_catalog(client)

    orgs = client.get("/orgs")
    assert orgs.status_code == 200
    assert any(org["id"] == org_id for org in orgs.json())

    units = client.get(f"/orgs/{org_id}/units")
    assert units.status_code == 200
    assert units.json()[0]["nome"] == "CT Teste"

    created = client.post("/requests", json=_payload(org_id, unit_id, type_id))
    assert created.status_code == 201, created.text
    data = created.json()
    assert data["protocolo"].startswith("PRT-")
    assert data["status"] == "PENDENTE"
    assert data["org_nome"] == "SMAS"
    assert data["unit_nome"] == "CT Teste"

    listed = client.get("/requests")
    assert listed.status_code == 200
    assert len(listed.json()) == 1

    patched = client.patch(
        f"/requests/{data['id']}/status",
        json={"status": "FEITO", "email_enviado": "ENVIADO"},
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["status"] == "FEITO"
    assert patched.json()["email_enviado"] == "ENVIADO"


def test_rejects_unit_from_another_org(client):
    org_id, _unit_id, type_id = _create_catalog(client, slug="org-a", nome="Orgao A")
    other_org_id, other_unit_id, _ = _create_catalog(client, slug="org-b", nome="Orgao B")

    response = client.post("/requests", json=_payload(org_id, other_unit_id, type_id))

    assert response.status_code == 400
    assert response.json()["detail"] == "unidade invalida para o orgao"
    assert other_org_id != org_id


def test_gestor_sees_only_own_org_and_manages_its_units(client, monkeypatch):
    org_id, unit_id, type_id = _create_catalog(client, slug="org-a", nome="Orgao A")
    other_org_id, other_unit_id, other_type_id = _create_catalog(
        client, slug="org-b", nome="Orgao B"
    )

    first = client.post("/requests", json=_payload(org_id, unit_id, type_id))
    assert first.status_code == 201
    second = client.post(
        "/requests", json=_payload(other_org_id, other_unit_id, other_type_id)
    )
    assert second.status_code == 201

    added = client.post(
        f"/admin/orgs/{org_id}/gestores", json={"email": "gestor@prefeitura.rio"}
    )
    assert added.status_code == 200, added.text

    with _client_as(monkeypatch, "gestor@prefeitura.rio") as gestor:
        me = gestor.get("/me")
        assert me.status_code == 200
        assert me.json()["role"] == "gestor"
        assert [org["id"] for org in me.json()["orgs"]] == [org_id]

        listed = gestor.get("/requests")
        assert listed.status_code == 200
        requests = listed.json()
        assert len(requests) == 1
        assert requests[0]["org_id"] == org_id

        forbidden_admin = gestor.post(
            "/admin/orgs", json={"slug": "nope", "nome": "Nope", "sigla": "N"}
        )
        assert forbidden_admin.status_code == 403

        forbidden_other = gestor.get(f"/admin/orgs/{other_org_id}/units")
        assert forbidden_other.status_code == 403

        new_unit = gestor.post(
            f"/admin/orgs/{org_id}/units", json={"nome": "Nova Unidade"}
        )
        assert new_unit.status_code == 201
        patched_unit = gestor.patch(
            f"/admin/orgs/{org_id}/units/{new_unit.json()['id']}",
            json={"ativo": False},
        )
        assert patched_unit.status_code == 200
        assert patched_unit.json()["ativo"] is False

        patched = gestor.patch(
            f"/requests/{requests[0]['id']}/status",
            json={"status": "FEITO"},
        )
        assert patched.status_code == 200, patched.text
        assert patched.json()["feito_por"] == "gestor@prefeitura.rio"


def test_preenchedor_only_own_requests(client, monkeypatch):
    org_id, unit_id, type_id = _create_catalog(client)
    admin_request = client.post("/requests", json=_payload(org_id, unit_id, type_id))
    assert admin_request.status_code == 201

    with _client_as(monkeypatch, "preenchedor@prefeitura.rio") as preenchedor:
        me = preenchedor.get("/me")
        assert me.status_code == 200
        assert me.json()["role"] == "preenchedor"
        assert me.json()["orgs"] == []

        assert preenchedor.get("/requests").json() == []
        assert preenchedor.post(
            "/admin/orgs", json={"slug": "nope", "nome": "Nope", "sigla": "N"}
        ).status_code == 403
        assert preenchedor.get(f"/admin/orgs/{org_id}").status_code == 403
        assert preenchedor.get(
            f"/requests/{admin_request.json()['id']}"
        ).status_code == 403

        own = preenchedor.post("/requests", json=_payload(org_id, unit_id, type_id))
        assert own.status_code == 201
        own_data = own.json()
        assert own_data["created_by_email"] == "preenchedor@prefeitura.rio"
        listed = preenchedor.get("/requests").json()
        assert len(listed) == 1
        assert listed[0]["id"] == own_data["id"]


def test_admin_promotes_preenchedor_to_admin(client, monkeypatch):
    _create_catalog(client)

    with _client_as(monkeypatch, "futuro-admin@prefeitura.rio") as candidate:
        assert candidate.get("/me").json()["role"] == "preenchedor"

    _restore_admin(monkeypatch)

    users = client.get("/admin/users")
    assert users.status_code == 200
    target = next(
        user for user in users.json() if user["email"] == "futuro-admin@prefeitura.rio"
    )

    promoted = client.patch(
        f"/admin/users/{target['id']}", json={"role": "admin"}
    )
    assert promoted.status_code == 200, promoted.text
    assert promoted.json()["role"] == "admin"

    with _client_as(monkeypatch, "futuro-admin@prefeitura.rio") as new_admin:
        assert new_admin.get("/me").json()["role"] == "admin"
        assert new_admin.get("/admin/orgs").status_code == 200

    _restore_admin(monkeypatch)
