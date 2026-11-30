from __future__ import annotations

from fastapi.testclient import TestClient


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


def test_full_request_flow(client):
    me = client.get("/me")
    assert me.status_code == 200
    assert me.json()["role"] == "super_admin"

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


def test_gestor_sees_only_own_org(client, monkeypatch):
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

    monkeypatch.setenv("CADASTRO_DEV_EMAIL", "gestor@prefeitura.rio")

    from app.config import get_settings

    get_settings.cache_clear()

    from app.main import create_app

    with TestClient(create_app()) as gestor:
        me = gestor.get("/me")
        assert me.status_code == 200
        assert me.json()["role"] == "solicitante"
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

        patched = gestor.patch(
            f"/requests/{requests[0]['id']}/status",
            json={"status": "FEITO"},
        )
        assert patched.status_code == 200, patched.text
        assert patched.json()["feito_por"] == "gestor@prefeitura.rio"
