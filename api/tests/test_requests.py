from __future__ import annotations

import json
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing

import pytest
from fastapi.testclient import TestClient

from app.db import connect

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
        "cpf": "52998224725",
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


def test_retired_gestor_keeps_only_requester_access(client, monkeypatch, legacy_gestor):
    org = _create_catalog(client, slug="org-a", nome="Órgão A")
    other = _create_catalog(client, slug="org-b", nome="Órgão B")
    first = client.post("/requests", json=_payload(*org))
    assert first.status_code == 201
    identity = "gestor@prefeitura.rio"
    legacy_gestor(identity, org[0])

    with _client_as(monkeypatch, identity) as former:
        me = former.get("/me").json()
        assert me["role"] == me["perfil"] == "preenchedor"
        assert me["orgs"] == me["orgaos_administrados"] == []
        assert me["pode_solicitar_para_qualquer_orgao"]
        other_path = f"/requests/{first.json()['id']}"
        assert former.get(other_path).status_code == 403
        assert former.patch(f"{other_path}/status", json={"status": "FEITO"}).status_code == 403
        assert former.get(f"/admin/orgs/{org[0]}/units").status_code == 403

        own = former.post("/requests", json=_payload(*other))
        assert own.status_code == 201, own.text
        assert [item["id"] for item in former.get("/requests").json()] == [own.json()["id"]]
        assert former.post("/requests", json={**_payload(*other), "tipo_conta": "Gestor local"}).status_code == 422

    with closing(connect()) as db, db:
        db.execute("UPDATE requests SET tipo_conta = 'Gestor local' WHERE id = ?", (own.json()["id"],))
    with _client_as(monkeypatch, identity) as former:
        assert former.get(f"/requests/{own.json()['id']}").json()["tipo_conta"] == "Gestor local"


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
    assert promoted.json()["perfil"] == "master"
    assert promoted.json()["orgaos_administrados"] == []

    with _client_as(monkeypatch, "futuro-admin@prefeitura.rio") as new_admin:
        assert new_admin.get("/me").json()["role"] == "admin"
        assert new_admin.get("/admin/orgs").status_code == 200

    _restore_admin(monkeypatch)


def test_cpf_checksum_on_request_creation(client):
    payload = _payload(*_create_catalog(client))

    for invalid in ("52998224726", "00000000000", "5299822472", "abc52998224725"):
        response = client.post("/requests", json={**payload, "cpf": invalid})
        assert response.status_code == 422
        assert response.json()["detail"][0]["loc"] == ["body", "cpf"]

    for valid in ("52998224725", "529.982.247-25", None):
        response = client.post("/requests", json={**payload, "cpf": valid})
        assert response.status_code == 201, response.text
        assert response.json()["cpf"] == valid


def test_email_and_phone_validation_on_request_creation(client):
    payload = _payload(*_create_catalog(client))

    for invalid_email in ("sem-arroba.com", "user@localhost", "user name@example.com"):
        response = client.post("/requests", json={**payload, "email": invalid_email})
        assert response.status_code == 422
        assert response.json()["detail"][0]["loc"] == ["body", "email"]

    for field in ("responsavel_email", "email_institucional_responsavel"):
        bad = client.post("/requests", json={**payload, field: "invalido"})
        assert bad.status_code == 422
        assert bad.json()["detail"][0]["loc"] == ["body", field]

    for invalid_phone in (
        "12345",
        "00987654321",
        "20987654321",
        "21887654321",
        "2198765432",
        "21999999999",
        "2133333333",
        "(21) 98765-abcd",
    ):
        response = client.post("/requests", json={**payload, "telefone": invalid_phone})
        assert response.status_code == 422
        assert response.json()["detail"][0]["loc"] == ["body", "telefone"]

    for valid_phone in ("21900000000", "(21) 98765-4321", "+55 (21) 98765-4321", "(21) 2976-1234", None):
        response = client.post(
            "/requests",
            json={**payload, "telefone": valid_phone, "responsavel_email": "chefia@prefeitura.rio"},
        )
        assert response.status_code == 201, response.text
        assert response.json()["telefone"] == valid_phone


def test_org_admin_permissions_and_revocation(client, monkeypatch, legacy_gestor):
    first = _create_catalog(client, slug="org-a", nome="Órgão A")
    second = _create_catalog(client, slug="org-b", nome="Órgão B")
    first_id, second_id = first[0], second[0]
    requests = [client.post("/requests", json=_payload(*parts)).json() for parts in (first, second)]
    endpoint = f"/admin/orgs/{first_id}/administradores"
    identity = "adm-orgao@prefeitura.rio"
    assert client.post(endpoint, json={"email": identity}).status_code == 200
    user_id = client.get(endpoint).json()[0]["user_id"]
    gestor_id = legacy_gestor("gestor-org@prefeitura.rio", first_id)

    with _client_as(monkeypatch, identity) as admin:
        me = admin.get("/me").json()
        assert me["perfil"] == "admin_orgao"
        assert me["role"] == "gestor"
        assert [(org["id"], org["papel"]) for org in me["orgs"]] == [(first_id, "gestor")]
        assert me["pode_solicitar_para_qualquer_orgao"] is True
        assert [org["id"] for org in admin.get("/admin/orgs").json()] == [first_id]
        assert admin.get(f"/admin/orgs/{first_id}").json()["gestores"] == []
        assert admin.get(f"/admin/orgs/{first_id}/gestores").status_code == 403
        assert admin.get(f"/admin/orgs/{second_id}").status_code == 403
        assert admin.post("/admin/orgs", json={"slug": "new", "nome": "Novo"}).status_code == 403
        assert admin.patch(f"/admin/orgs/{first_id}", json={"ativo": False}).status_code == 403
        assert admin.patch(f"/admin/orgs/{first_id}", json={"nome": "Novo Nome"}).status_code == 403
        for resource in ("units", "professional-types"):
            path = f"/admin/orgs/{first_id}/{resource}"
            created = admin.post(path, json={"nome": "Novo item"})
            assert created.status_code == 201, created.text
            assert admin.get(path).status_code == 200
            assert admin.patch(f"{path}/{created.json()['id']}", json={"ativo": False}).status_code == 200
            assert admin.post(f"/admin/orgs/{second_id}/{resource}", json={"nome": "Outro item"}).status_code == 403
        assert admin.post(f"/admin/orgs/{first_id}/gestores", json={"email": "local@prefeitura.rio"}).status_code == 403
        assert admin.delete(f"/admin/orgs/{first_id}/gestores/{gestor_id}").status_code == 403
        assert admin.post(endpoint, json={"email": "local@prefeitura.rio"}).status_code == 403
        assert admin.get(f"/orgs/{first_id}/form/draft").status_code == 200
        org_question = {"id": "setor_orgao", "label": "Setor", "type": "text", "required": False}
        assert admin.put(f"/orgs/{first_id}/form/draft", json={"questions": [org_question]}).status_code == 200
        published = admin.post(f"/orgs/{first_id}/form/publish", json={"questions": [org_question]})
        assert published.status_code == 200
        assert [q["id"] for q in published.json()["questions"]] == ["setor_orgao"]
        assert admin.post(f"/orgs/{first_id}/form/activate-smas").status_code == 403
        assert admin.get(f"/orgs/{second_id}/form/draft").status_code == 403
        assert admin.put(f"/orgs/{second_id}/form/draft", json={"questions": []}).status_code == 403
        assert admin.post(f"/orgs/{second_id}/form/publish", json={"questions": []}).status_code == 403
        assert [record["id"] for record in admin.get("/requests").json()] == [requests[0]["id"]]
        for request, status in zip(requests, (200, 403), strict=True):
            assert admin.patch(f"/requests/{request['id']}/status", json={"status": "FEITO"}).status_code == status

        own = admin.post("/requests", json=_payload(*second))
        assert own.status_code == 201
        own_id = own.json()["id"]
        assert {record["id"] for record in admin.get("/requests").json()} == {requests[0]["id"], own_id}
        assert admin.get(f"/requests/{own_id}").status_code == 200
        assert admin.patch(f"/requests/{own_id}/status", json={"status": "FEITO"}).status_code == 403

    _restore_admin(monkeypatch)
    assert client.delete(f"{endpoint}/{user_id}").status_code == 200
    with _client_as(monkeypatch, identity) as admin:
        assert admin.get("/admin/orgs").status_code == 403
        assert admin.get("/me").json()["orgs"] == []
        assert [record["id"] for record in admin.get("/requests").json()] == [own_id]


def test_org_admin_with_legacy_gestor_links_keeps_only_administrative_scope(client, monkeypatch, legacy_gestor):
    administered = _create_catalog(client, slug="org-a", nome="Órgão A")
    managed = _create_catalog(client, slug="org-b", nome="Órgão B")
    identity = "admin-e-gestor@prefeitura.rio"
    admin_org_id, managed_org_id = administered[0], managed[0]
    assert client.post(f"/admin/orgs/{admin_org_id}/administradores", json={"email": identity}).status_code == 200
    user_id = legacy_gestor(identity, admin_org_id, managed_org_id)

    with _client_as(monkeypatch, identity) as user:
        me = user.get("/me").json()
        assert me["perfil"] == "admin_orgao"
        assert user.get("/admin/users").status_code == 403
        assert user.patch(f"/admin/users/{user_id}", json={"role": "admin"}).status_code == 403
        assert [org["id"] for org in me["orgs"]] == [admin_org_id]
        assert [org["id"] for org in me["orgaos_administrados"]] == [admin_org_id]
        assert me["pode_solicitar_para_qualquer_orgao"] is True
        created = [user.post("/requests", json=_payload(*catalog)) for catalog in (administered, managed)]
        assert [response.status_code for response in created] == [201, 201]
        request_ids = [response.json()["id"] for response in created]
        assert {record["id"] for record in user.get("/requests").json()} == set(request_ids)
        for request_id, status in zip(request_ids, (200, 403), strict=True):
            path = f"/requests/{request_id}"
            assert user.get(path).status_code == 200
            assert user.patch(f"{path}/status", json={"status": "FEITO"}).status_code == status

        for resource in ("units", "professional-types"):
            payload = {"nome": "Novo item"}
            assert user.post(f"/admin/orgs/{admin_org_id}/{resource}", json=payload).status_code == 201
            assert user.post(f"/admin/orgs/{managed_org_id}/{resource}", json=payload).status_code == 403

    _restore_admin(monkeypatch)
    inactive, *_ = _create_catalog(client, slug="org-inativo", nome="Órgão inativo")
    assert client.post(f"/admin/orgs/{inactive}/administradores", json={"email": identity}).status_code == 200
    legacy_gestor(identity, inactive)
    assert client.patch(f"/admin/orgs/{inactive}", json={"ativo": False}).status_code == 200

    users = client.get("/admin/users").json()
    listed = next(user for user in users if user["id"] == user_id)
    assert listed["role"] == "preenchedor"
    assert listed["perfil"] == me["perfil"]
    assert [org["id"] for org in listed["orgs"]] == [admin_org_id, managed_org_id]
    assert listed["orgaos_administrados"] == me["orgaos_administrados"]
    assert client.get("/admin/users?limit=1").json() == [listed]
    assert client.get("/admin/users?limit=1&offset=1").json()[0]["perfil"] == "master"

    endpoint = f"/admin/users/{user_id}"
    promoted = client.patch(endpoint, json={"role": "admin"})
    assert promoted.status_code == 200
    assert promoted.json() == {**listed, "role": "admin", "perfil": "master"}
    demoted = client.patch(endpoint, json={"role": "preenchedor"})
    assert demoted.status_code == 200
    assert demoted.json() == listed

    assert client.delete(f"/admin/orgs/{admin_org_id}/administradores/{user_id}").status_code == 200
    updated = client.get("/admin/users?limit=1").json()[0]
    assert updated == {**listed, "perfil": "gestor", "orgaos_administrados": []}
    with _client_as(monkeypatch, identity) as user:
        me = user.get("/me").json()
        assert me["perfil"] == "preenchedor"
        assert me["orgaos_administrados"] == me["orgs"] == []
        assert user.get(f"/requests/{request_ids[0]}").status_code == 200
        assert user.patch(f"/requests/{request_ids[0]}/status", json={"status": "FEITO"}).status_code == 403

    _restore_admin(monkeypatch)
    for org_id in (admin_org_id, managed_org_id):
        assert client.delete(f"/admin/orgs/{org_id}/gestores/{user_id}").status_code == 200
    assert client.get("/admin/users?limit=1").json()[0] == {
        **listed, "perfil": "preenchedor", "orgaos_administrados": [], "orgs": [],
    }


def test_only_pendente_and_feito_transitions_are_allowed(client, monkeypatch):
    org = _create_catalog(client)
    owner = "solicitante@prefeitura.rio"
    manager = "admin-org@prefeitura.rio"
    assert client.post(f"/admin/orgs/{org[0]}/administradores", json={"email": manager}).status_code == 200
    with _client_as(monkeypatch, owner) as author:
        own, managed = [author.post("/requests", json=_payload(*org)).json() for _ in range(2)]
        assert not own["pode_cancelar"] and not own["pode_concluir"]
        for status in ("FEITO", "CANCELADO", "EM_ANDAMENTO", "JA_EXISTENTE"):
            assert author.patch(f"/requests/{own['id']}/status", json={"status": status}).status_code == 403
    with _client_as(monkeypatch, manager) as gestor:
        for rejected in ("EM_ANDAMENTO", "JA_EXISTENTE", "CANCELADO"):
            assert gestor.patch(f"/requests/{managed['id']}/status", json={"status": rejected}).status_code == 422
        done = gestor.patch(f"/requests/{managed['id']}/status", json={"status": "FEITO"})
        assert done.status_code == 200
        assert done.json()["status"] == "FEITO"
        assert done.json()["pode_concluir"] is False
        assert done.json()["pode_cancelar"] is False
        assert gestor.patch(f"/requests/{managed['id']}/status", json={"status": "PENDENTE"}).status_code == 409
    # Registros legados EM_ANDAMENTO ainda podem ser concluídos como FEITO
    with closing(connect()) as db, db:
        db.execute("UPDATE requests SET status = 'EM_ANDAMENTO' WHERE id = ?", (own["id"],))
    with _client_as(monkeypatch, manager) as gestor:
        legacy_done = gestor.patch(f"/requests/{own['id']}/status", json={"status": "FEITO"})
        assert legacy_done.status_code == 200 and legacy_done.json()["status"] == "FEITO"


def test_concurrent_completion_is_serialized(client):
    org = _create_catalog(client)
    request = client.post("/requests", json=_payload(*org)).json()
    path = f"/requests/{request['id']}/status"
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: client.patch(path, json={"status": "FEITO"}), range(2)))
    assert all(result.status_code == 200 for result in results)
    assert client.patch(path, json={"status": "PENDENTE"}).status_code == 409
    with closing(connect()) as db:
        assert db.execute("SELECT COUNT(*) FROM request_events WHERE tipo = 'status'").fetchone()[0] == 1
        recipients = db.execute("SELECT recipient FROM request_completion_mail ORDER BY recipient").fetchall()
        assert [row["recipient"] for row in recipients] == ["admin@prefeitura.rio", "maria@example.com"]


def test_saving_observation_after_completion_keeps_mail_queue(client, monkeypatch):
    org = _create_catalog(client)
    reviewer = "revisor@prefeitura.rio"
    assert client.post(f"/admin/orgs/{org[0]}/administradores", json={"email": reviewer}).status_code == 200
    created = client.post("/requests", json=_payload(*org))
    assert created.status_code == 201, created.text
    request_path = f"/requests/{created.json()['id']}"
    completed = client.patch(f"{request_path}/status", json={"status": "FEITO", "obs": "Conta criada"})
    assert completed.status_code == 200, completed.text

    with closing(connect()) as db, db:
        db.execute("UPDATE request_completion_mail SET status = 'accepted', attempts = 1")

    with _client_as(monkeypatch, reviewer) as org_admin:
        updated = org_admin.patch(f"{request_path}/status", json={"status": "FEITO", "obs": "Conta validada"})
        assert updated.status_code == 200, updated.text
        assert updated.json()["status"] == "FEITO"
        assert updated.json()["feito_por"] == ADMIN_EMAIL
        assert updated.json()["notificacao_conclusao"] == "aceita"
    _restore_admin(monkeypatch)
    assert client.get(request_path).json()["obs"] == "Conta validada"

    events = client.get(f"{request_path}/events").json()
    assert events[0]["actor_email"] == reviewer
    assert json.loads(events[0]["antes"])["obs"] == "Conta criada"
    assert json.loads(events[0]["depois"])["obs"] == "Conta validada"
    with closing(connect()) as db:
        assert [tuple(row) for row in db.execute(
            "SELECT recipient, status, attempts FROM request_completion_mail ORDER BY recipient"
        )] == [(ADMIN_EMAIL, "accepted", 1), ("maria@example.com", "accepted", 1)]


def test_unverified_owner_cannot_cancel(client, monkeypatch):
    org = _create_catalog(client)
    owner = "solicitante@prefeitura.rio"
    with _client_as(monkeypatch, owner) as author:
        record = author.post("/requests", json=_payload(*org)).json()
    monkeypatch.setenv("CADASTRO_NOAUTH", "0")
    monkeypatch.setenv("CADASTRO_EMAIL_LOGIN", "1")
    with _client_as(monkeypatch, owner) as unverified:
        token = unverified.post("/auth/email", json={"email": owner}).json()["token"]
        headers = {"Authorization": f"Bearer {token}"}
        path = f"/requests/{record['id']}"
        assert unverified.get(path, headers=headers).json()["pode_cancelar"] is False
        assert unverified.patch(f"{path}/status", json={"status": "CANCELADO"}, headers=headers).status_code == 403


def test_completion_mail_deduplicates_and_keeps_partial_delivery(client, monkeypatch):
    import smtplib
    from dataclasses import replace

    from app.completion_mail import send_next
    from app.config import get_settings

    org = _create_catalog(client)
    same = client.post("/requests", json={**_payload(*org), "email": ADMIN_EMAIL}).json()
    distinct = client.post("/requests", json=_payload(*org)).json()
    for record in (same, distinct):
        path = f"/requests/{record['id']}/status"
        assert client.patch(path, json={"status": "FEITO"}).json()["notificacao_conclusao"] == "pendente"
        assert client.patch(path, json={"status": "CANCELADO"}).status_code == 409

    sent = []

    class Mailbox:
        def __init__(self, *_args, **_kwargs):
            pass

        def send_message(self, message):
            if message["To"] == "maria@example.com":
                raise smtplib.SMTPServerDisconnected()
            sent.append(str(message["To"]))
            assert "PRT-" in str(message["Subject"])

        def close(self):
            pass

    monkeypatch.setattr(smtplib, "SMTP", Mailbox)
    settings = replace(get_settings(), smtp_host="127.0.0.1", smtp_from="avisos@example.com")
    assert [send_next(settings) for _ in range(4)] == [True, True, True, False]
    assert sent == [ADMIN_EMAIL, ADMIN_EMAIL]
    assert client.get(f"/requests/{same['id']}").json()["notificacao_conclusao"] == "aceita"
    assert client.get(f"/requests/{distinct['id']}").json()["notificacao_conclusao"] == "verificar"


@pytest.mark.parametrize(
    ("tipo", "owner_subject", "requester_action"),
    [
        ("Cadastro", "Conta criada", "criar a conta"),
        ("Alteração", "Conta atualizada", "alterar a conta"),
    ],
)
def test_completion_mail_uses_recipient_role(client, monkeypatch, tipo, owner_subject, requester_action):
    from dataclasses import replace

    from app import completion_mail
    from app.config import get_settings

    payload = {**_payload(*_create_catalog(client)), "tipo_solicitacao": tipo}
    record = client.post("/requests", json=payload).json()
    assert client.patch(f"/requests/{record['id']}/status", json={"status": "FEITO"}).status_code == 200

    sent = {}

    def capture(_settings, recipient, subject, text, html):
        assert recipient not in sent
        sent[recipient] = subject, text, html
        return "accepted"

    monkeypatch.setattr(completion_mail, "_webhook_send", capture)
    settings = replace(get_settings(), mail_webhook_url="https://example.com/mail")
    assert [completion_mail.send_next(settings) for _ in range(3)] == [True, True, False]

    subject, text, html = sent[ADMIN_EMAIL]
    assert subject == f"Solicitação concluída no Prontuário Carioca — {record['protocolo']}"
    for body in (text, html):
        assert requester_action in body
        assert "Minhas solicitações" in body
        assert "credenciais" not in body
        assert "Olá, Maria" not in body

    subject, text, html = sent[payload["email"]]
    assert subject == f"{owner_subject} no Prontuário Carioca — {record['protocolo']}"
    for body in (text, html):
        assert "Olá, Maria Silva!" in body
        assert "credenciais" in body
    assert client.get(f"/requests/{record['id']}").json()["notificacao_conclusao"] == "aceita"


def test_completion_mail_resumes_retry_and_flags_interrupted_attempt(client, monkeypatch):
    from dataclasses import replace
    from types import SimpleNamespace

    from app import completion_mail
    from app.config import get_settings

    org = _create_catalog(client)
    record = client.post("/requests", json=_payload(*org)).json()
    assert client.patch(f"/requests/{record['id']}/status", json={"status": "FEITO"}).status_code == 200
    now = 100
    monkeypatch.setattr(completion_mail, "time", SimpleNamespace(time=lambda: now))
    monkeypatch.setattr(completion_mail, "_smtp_result", lambda *_: "pending")
    settings = replace(get_settings(), smtp_host="127.0.0.1", smtp_from="avisos@example.com")
    assert completion_mail.send_next(settings)
    with closing(connect()) as db, db:
        interrupted = completion_mail._claim(db, now)
        assert interrupted["recipient"] == "maria@example.com"
    assert not completion_mail.send_next(settings)
    now += completion_mail.STALE_AFTER
    monkeypatch.setattr(completion_mail, "_smtp_result", lambda *_: "accepted")
    assert completion_mail.send_next(settings)
    assert not completion_mail.send_next(settings)
    with closing(connect()) as db:
        assert [tuple(row) for row in db.execute(
            "SELECT recipient, status, attempts FROM request_completion_mail ORDER BY recipient"
        )] == [(ADMIN_EMAIL, "accepted", 2), ("maria@example.com", "review", 1)]


def test_completion_mail_google_smtp_starttls_login_and_account_created_body(client, monkeypatch):
    import smtplib
    from dataclasses import replace

    from app.completion_mail import send_next
    from app.config import get_settings

    org = _create_catalog(client)
    payload = {**_payload(*org), "email": ADMIN_EMAIL, "tipo_solicitacao": "Cadastro"}
    record = client.post("/requests", json=payload).json()
    assert client.patch(f"/requests/{record['id']}/status", json={"status": "FEITO"}).status_code == 200

    events: list[tuple] = []

    class FakeGoogleSMTP:
        def __init__(self, host, port, timeout=None):
            events.append(("connect", host, port, timeout))

        def ehlo(self):
            events.append(("ehlo",))

        def starttls(self, context=None):
            events.append(("starttls", context is not None))

        def login(self, user, password):
            events.append(("login", user, password))

        def send_message(self, message):
            plain = message.get_body(preferencelist=("plain",)).get_content()
            html_part = message.get_body(preferencelist=("html",)).get_content()
            events.append(("send", str(message["From"]), str(message["To"]), str(message["Subject"]), plain, html_part))

        def close(self):
            events.append(("close",))

    monkeypatch.setattr(smtplib, "SMTP", FakeGoogleSMTP)
    settings = replace(
        get_settings(),
        smtp_host="smtp.gmail.com",
        smtp_port=587,
        smtp_security="auto",
        smtp_user="avisos@prefeitura.rio",
        smtp_password="app-password-teste",
        smtp_from="Cadastro Prontuário Social <avisos@prefeitura.rio>",
    )
    assert send_next(settings) is True
    assert send_next(settings) is False

    assert events[0] == ("connect", "smtp.gmail.com", 587, 10)
    assert ("starttls", True) in events
    assert ("login", "avisos@prefeitura.rio", "app-password-teste") in events
    send_event = next(ev for ev in events if ev[0] == "send")
    assert send_event[1] == "Cadastro Prontuário Social <avisos@prefeitura.rio>"
    assert send_event[2] == ADMIN_EMAIL
    assert send_event[3] == f"Conta criada no Prontuário Carioca — {record['protocolo']}"
    assert "credenciais de login" in send_event[4]
    assert (record["nome_social"] or record["nome_completo"]) in send_event[4]
    assert record["org_nome"] in send_event[4]
    assert record["unit_nome"] in send_event[4]
    assert "#193257" in send_event[5]
    assert "credenciais de login" in send_event[5]
    assert client.get(f"/requests/{record['id']}").json()["notificacao_conclusao"] == "aceita"


def test_completion_mail_google_smtp_ssl_465_and_alteracao_subject(client, monkeypatch):
    import smtplib
    from dataclasses import replace

    from app.completion_mail import send_next
    from app.config import get_settings

    org = _create_catalog(client)
    payload = {**_payload(*org), "email": ADMIN_EMAIL, "tipo_solicitacao": "Alteração"}
    record = client.post("/requests", json=payload).json()
    assert client.patch(f"/requests/{record['id']}/status", json={"status": "FEITO"}).status_code == 200

    sent_subjects: list[str] = []
    ssl_calls: list[tuple] = []

    class FakeGoogleSMTPSSL:
        def __init__(self, host, port, timeout=None, context=None):
            ssl_calls.append((host, port, context is not None))

        def login(self, user, password):
            ssl_calls.append(("login", user, password))

        def send_message(self, message):
            sent_subjects.append(str(message["Subject"]))

        def close(self):
            pass

    monkeypatch.setattr(smtplib, "SMTP_SSL", FakeGoogleSMTPSSL)
    settings = replace(
        get_settings(),
        smtp_host="smtp.gmail.com",
        smtp_port=465,
        smtp_security="auto",
        smtp_user="avisos@prefeitura.rio",
        smtp_password="app-password-teste",
        smtp_from="avisos@prefeitura.rio",
    )
    assert send_next(settings) is True
    assert ssl_calls == [("smtp.gmail.com", 465, True), ("login", "avisos@prefeitura.rio", "app-password-teste")]
    assert sent_subjects == [f"Conta atualizada no Prontuário Carioca — {record['protocolo']}"]


def test_completion_mail_auth_failure_marks_review_without_retry(client, monkeypatch):
    import smtplib
    from dataclasses import replace

    from app.completion_mail import send_next
    from app.config import get_settings

    org = _create_catalog(client)
    record = client.post("/requests", json={**_payload(*org), "email": ADMIN_EMAIL}).json()
    assert client.patch(f"/requests/{record['id']}/status", json={"status": "FEITO"}).status_code == 200

    class AuthErrorSMTP:
        def __init__(self, *_args, **_kwargs):
            pass

        def ehlo(self):
            pass

        def starttls(self, context=None):
            pass

        def login(self, *_args):
            raise smtplib.SMTPAuthenticationError(535, b"Username and Password not accepted")

        def close(self):
            pass

    monkeypatch.setattr(smtplib, "SMTP", AuthErrorSMTP)
    settings = replace(
        get_settings(),
        smtp_host="smtp.gmail.com",
        smtp_port=587,
        smtp_user="avisos@prefeitura.rio",
        smtp_password="wrong-password",
        smtp_from="avisos@prefeitura.rio",
    )
    assert send_next(settings) is True
    assert client.get(f"/requests/{record['id']}").json()["notificacao_conclusao"] == "verificar"


def test_smtp_security_settings_validation(monkeypatch):
    import pytest

    from app.config import get_settings
    from app.main import _validate_security_settings

    monkeypatch.setenv("CADASTRO_NOAUTH", "1")
    monkeypatch.setenv("CADASTRO_SMTP_HOST", "smtp.gmail.com")
    monkeypatch.setenv("CADASTRO_SMTP_PORT", "587")
    monkeypatch.setenv("CADASTRO_SMTP_USER", "avisos@prefeitura.rio")
    monkeypatch.delenv("CADASTRO_SMTP_PASSWORD", raising=False)
    monkeypatch.delenv("CADASTRO_SMTP_FROM", raising=False)
    get_settings.cache_clear()
    with pytest.raises(RuntimeError, match="CADASTRO_SMTP_USER e CADASTRO_SMTP_PASSWORD"):
        _validate_security_settings()

    monkeypatch.setenv("CADASTRO_SMTP_PASSWORD", "senha-app-teste")
    monkeypatch.setenv("CADASTRO_SMTP_SECURITY", "invalido")
    get_settings.cache_clear()
    with pytest.raises(RuntimeError, match="CADASTRO_SMTP_SECURITY"):
        _validate_security_settings()

    monkeypatch.setenv("CADASTRO_SMTP_SECURITY", "none")
    get_settings.cache_clear()
    with pytest.raises(RuntimeError, match="Autenticacao SMTP externa exige TLS"):
        _validate_security_settings()

    monkeypatch.setenv("CADASTRO_SMTP_SECURITY", "auto")
    get_settings.cache_clear()
    _validate_security_settings()
    assert get_settings().smtp_from == "avisos@prefeitura.rio"


def test_completion_mail_apps_script_webhook_signs_payload_and_marks_accepted(client, monkeypatch):
    import base64
    import hashlib
    import hmac
    import json
    import urllib.request
    from dataclasses import replace

    from app.completion_mail import send_next
    from app.config import get_settings

    org = _create_catalog(client)
    record = client.post("/requests", json={**_payload(*org), "email": ADMIN_EMAIL}).json()
    assert client.patch(f"/requests/{record['id']}/status", json={"status": "FEITO"}).status_code == 200

    captured: list[tuple] = []

    class FakeResponse:
        status = 200

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def read(self):
            return json.dumps({"ok": True}).encode("utf-8")

    def fake_urlopen(request, timeout=None):
        captured.append((request.full_url, request.get_method(), request.data, timeout))
        return FakeResponse()

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    secret = "segredo-webhook-teste-123"
    settings = replace(
        get_settings(),
        mail_webhook_url="https://script.google.com/macros/s/demo/exec",
        mail_webhook_secret=secret,
    )
    assert send_next(settings) is True
    assert send_next(settings) is False

    assert len(captured) == 1
    url, method, raw_body, timeout = captured[0]
    assert url == "https://script.google.com/macros/s/demo/exec"
    assert method == "POST"
    assert timeout == 15

    envelope = json.loads(raw_body.decode("utf-8"))
    payload_b64 = envelope["payload"]
    expected_sig = base64.urlsafe_b64encode(
        hmac.new(secret.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).digest()
    ).rstrip(b"=").decode("ascii")
    assert envelope["sig"] == expected_sig

    padded = payload_b64 + "=" * (-len(payload_b64) % 4)
    decoded = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
    assert decoded["to"] == ADMIN_EMAIL
    assert decoded["subject"] == f"Conta criada no Prontuário Carioca — {record['protocolo']}"
    assert "credenciais de login" in decoded["body"]
    assert "credenciais de login" in decoded["html_body"]
    assert record["protocolo"] in decoded["html_body"]
    assert "#193257" in decoded["html_body"]
    assert decoded["sender_name"] == "Cadastro Prontuário Social"
    assert isinstance(decoded["ts"], int)
    assert client.get(f"/requests/{record['id']}").json()["notificacao_conclusao"] == "aceita"


def test_completion_mail_escapes_html_fields():
    from app.completion_mail import _compose_content

    _subject, _text, html_body = _compose_content(
        {
            "protocolo": "PRT-2026-00099",
            "tipo_solicitacao": "Cadastro",
            "nome_completo": "Maria <script>alert(1)</script>",
            "nome_social": None,
            "profissional_email": "maria@prefeitura.rio",
            "recipient": "maria@prefeitura.rio",
            "org_nome": "SMAS & GDS",
            "unit_nome": 'CRAS "Centro"',
        }
    )
    assert "<script>" not in html_body
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in html_body
    assert "SMAS &amp; GDS" in html_body
    assert "CRAS &quot;Centro&quot;" in html_body


def test_completion_mail_apps_script_webhook_error_classification(client, monkeypatch):
    import json
    import urllib.error
    import urllib.request
    from dataclasses import replace

    from app.completion_mail import _webhook_result
    from app.config import get_settings

    item = {
        "protocolo": "PRT-2026-00001",
        "tipo_solicitacao": "Cadastro",
        "nome_completo": "Maria Silva",
        "nome_social": None,
        "profissional_email": "maria@example.com",
        "org_nome": "SMAS",
        "unit_nome": "CRAS",
        "recipient": "maria@example.com",
    }
    settings = replace(
        get_settings(),
        mail_webhook_url="https://script.google.com/macros/s/demo/exec",
        mail_webhook_secret="segredo",
    )

    def make_resp(body: bytes):
        class Resp:
            status = 200

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                return body

        return Resp()

    monkeypatch.setattr(urllib.request, "urlopen", lambda *_a, **_kw: make_resp(json.dumps({"ok": False, "retryable": True}).encode()))
    assert _webhook_result(settings, item) == "pending"

    monkeypatch.setattr(urllib.request, "urlopen", lambda *_a, **_kw: make_resp(json.dumps({"ok": False, "error": "invalid_signature"}).encode()))
    assert _webhook_result(settings, item) == "review"

    monkeypatch.setattr(urllib.request, "urlopen", lambda *_a, **_kw: make_resp(b"<html>Login Google</html>"))
    assert _webhook_result(settings, item) == "review"

    def raise_http(code: int):
        def _raiser(*_a, **_kw):
            raise urllib.error.HTTPError("https://script.google.com/exec", code, "err", {}, None)
        return _raiser

    monkeypatch.setattr(urllib.request, "urlopen", raise_http(503))
    assert _webhook_result(settings, item) == "pending"

    monkeypatch.setattr(urllib.request, "urlopen", raise_http(403))
    assert _webhook_result(settings, item) == "review"


def test_mail_webhook_settings_validation(monkeypatch):
    import pytest

    from app.config import get_settings
    from app.main import _validate_security_settings

    monkeypatch.setenv("CADASTRO_ENV", "production")
    monkeypatch.setenv("CADASTRO_NOAUTH", "0")
    monkeypatch.setenv("CADASTRO_EMAIL_LOGIN", "0")
    monkeypatch.setenv("CADASTRO_GOOGLE_CLIENT_ID", "test-client")
    monkeypatch.setenv("CADASTRO_CORS_ORIGINS", "https://cadastro-pcps.prefeitura.rio")
    monkeypatch.setenv("CADASTRO_MAIL_WEBHOOK_URL", "https://script.google.com/macros/s/demo/exec")
    monkeypatch.delenv("CADASTRO_MAIL_WEBHOOK_SECRET", raising=False)
    get_settings.cache_clear()
    with pytest.raises(RuntimeError, match="CADASTRO_MAIL_WEBHOOK_URL e CADASTRO_MAIL_WEBHOOK_SECRET"):
        _validate_security_settings()

    monkeypatch.setenv("CADASTRO_MAIL_WEBHOOK_URL", "http://example.com/hook")
    monkeypatch.setenv("CADASTRO_MAIL_WEBHOOK_SECRET", "segredo")
    get_settings.cache_clear()
    with pytest.raises(RuntimeError, match="deve usar HTTPS"):
        _validate_security_settings()

    monkeypatch.setenv("CADASTRO_MAIL_WEBHOOK_URL", "https://script.google.com/macros/s/demo/exec")
    get_settings.cache_clear()
    _validate_security_settings()


def test_publish_preserves_historical_labels_and_rejects_stale_submissions(client, monkeypatch, legacy_gestor):
    org = _create_catalog(client)
    other = _create_catalog(client, slug="other", nome="Outro")
    path = f"/orgs/{org[0]}/form"
    question = {"id": "setor", "label": "Setor", "type": "text", "required": True}
    draft = {"questions": [question]}
    legacy_gestor("local@prefeitura.rio", org[0])

    with _client_as(monkeypatch, "local@prefeitura.rio") as gestor:
        legacy = gestor.post("/requests", json=_payload(*org)).json()
        assert gestor.get(f"{path}/draft").status_code == 403
        assert gestor.put(f"{path}/draft", json=draft).status_code == 403
        assert gestor.post(f"{path}/publish", json=draft).status_code == 403
        assert gestor.post(f"{path}/activate-smas").status_code == 403
        assert gestor.put(f"/orgs/{other[0]}/form/draft", json=draft).status_code == 403
        assert gestor.patch(f"/admin/orgs/{org[0]}", json={"nome": "Alterado"}).status_code == 403
        assert gestor.post(f"/admin/orgs/{org[0]}/gestores", json={"email": "novo@prefeitura.rio"}).status_code == 403

    _restore_admin(monkeypatch)
    assert client.put(f"{path}/draft", json={**draft, "standard": []}).status_code == 422
    assert client.put(f"{path}/draft", json=draft).status_code == 200
    assert client.get(path).json()["questions"] == []
    version = client.post(f"{path}/publish", json=draft).json()["id"]

    with _client_as(monkeypatch, "local@prefeitura.rio") as gestor:
        submission = {**_payload(*org), "form_version_id": version}
        assert gestor.post("/requests", json=submission).status_code == 422
        submission["respostas_extras"] = {"setor": "Central"}
        response = gestor.post("/requests", json=submission)
        assert response.status_code == 201, response.text
        request_id = response.json()["id"]

    _restore_admin(monkeypatch)
    revised = {"questions": [{**question, "label": "Área"}]}
    assert client.put(f"{path}/draft", json=revised).status_code == 200
    assert client.post(f"{path}/publish", json=revised).status_code == 200

    with _client_as(monkeypatch, "local@prefeitura.rio") as gestor:
        assert gestor.post("/requests", json=submission).status_code == 409
        assert gestor.get(f"/requests/{request_id}").json()["respostas_extras"] == [
            {"label": "Setor", "value": "Central"},
        ]
        assert gestor.get(f"/requests/{legacy['id']}").json()["respostas_extras"] == []

    _restore_admin(monkeypatch)


def test_smas_model_and_catalog_scope(client, monkeypatch):
    smas = _create_catalog(client)
    other = _create_catalog(client, slug="other", nome="Outro")
    for org in (smas, other):
        result = client.post(f"/orgs/{org[0]}/form/activate-smas")
        assert result.status_code == 200, result.text
        config = result.json()
        assert config["model"] == "smas"
        assert config["consent"]
        payload = {**_payload(*org), "form_version_id": config["id"]}
        assert client.post("/requests", json=payload).status_code == 422
        response = client.post("/requests", json={
            **payload, "data_nascimento": "1990-01-01", "cargo": "Técnico",
            "telefone": "21900000000", "nome_responsavel_preenchimento": "Pessoa Fictícia",
            **{name: options[0] for name, options in config["choices"].items()},
        })
        assert response.status_code == 201, response.text

    assert client.post(f"/orgs/{smas[0]}/form/activate-smas").status_code == 200
    smas_units = [unit["nome"] for unit in client.get(f"/orgs/{smas[0]}/units").json()]
    assert len(smas_units) == len(set(smas_units)) == 66
    assert "CRAS ACARI" in smas_units
    assert len(client.get(f"/orgs/{other[0]}/units").json()) == 1

    smas_catalog = f"/orgs/{smas[0]}/professional-types"
    types = client.get(smas_catalog).json()
    form_config = client.get(f"/orgs/{smas[0]}/form").json()
    account_types = form_config["choices"]["tipo_conta"]
    assert "funcao_efetiva" not in form_config["choices"]
    assert account_types == [
        "Nível médio",
        "Nível superior",
        "Gestor Local / Prof. Nível Superior",
        "Acesso Personalizado",
    ]
    assert form_config["account_types"] == account_types
    assert {item["nome"] for item in types} == {
        "Recepcionista",
        "Entrevistador Social",
        "Articulador Comunitário",
        "Orientador Social",
        "Assistente Administrativo",
        "Tutor",
        "Assistente Social",
        "Pedagogo(a)",
        "Psicólogo(a)",
        "Advogado(a)",
    }
    assert "Nível médio" not in {item["nome"] for item in types}
    assert next(item["id"] for item in types if item["nome"] == "Assistente Social") == smas[2]
    assert [item["nome"] for item in client.get(f"/orgs/{other[0]}/professional-types").json()] == [
        "Assistente Social",
    ]

    invalid_account = client.post(
        "/requests",
        json={
            **_payload(*other),
            "form_version_id": client.get(f"/orgs/{other[0]}/form").json()["id"],
            "tipo_conta": "Conta Inexistente",
        },
    )
    assert invalid_account.status_code == 422

    recepcionista = next(item for item in types if item["nome"] == "Recepcionista")
    assert client.patch(
        f"/admin/orgs/{smas[0]}/professional-types/{recepcionista['id']}", json={"ativo": False},
    ).status_code == 200
    with _client_as(monkeypatch, ADMIN_EMAIL) as restarted:
        assert restarted.get(smas_catalog).json() == [item for item in types if item != recepcionista]


def test_optional_questions_and_drafts_are_independent(client):
    first = _create_catalog(client)
    second = _create_catalog(client, slug="other", nome="Outro")
    paths = [f"/orgs/{org[0]}/form" for org in (first, second)]
    for path in paths:
        assert client.post(f"{path}/activate-smas").status_code == 200
    assert client.put(f"{paths[0]}/draft", json={"questions": [], "hidden_fields": ["cpf"]}).status_code == 422
    draft = {
        "questions": [{"id": "setor", "label": "Setor", "type": "text"}],
        "hidden_fields": ["nome_social", "matricula"],
    }
    assert client.put(f"{paths[0]}/draft", json=draft).status_code == 200
    assert client.get(paths[0]).json()["hidden_fields"] == []
    legacy_draft = client.put(f"{paths[0]}/draft", json={"questions": draft["questions"]})
    assert legacy_draft.json()["hidden_fields"] == draft["hidden_fields"]
    published = client.post(f"{paths[0]}/publish", json=draft)
    assert published.status_code == 200, published.text
    first_form = published.json()
    assert first_form["hidden_fields"] == draft["hidden_fields"]
    assert first_form["questions"][0]["label"] == "Setor"
    assert client.get(paths[1]).json()["hidden_fields"] == []
    assert client.get(paths[1]).json()["questions"] == []
    assert client.get(f"{paths[1]}/draft").json()["hidden_fields"] == []

    response = client.post("/requests", json={**_payload(*first), "form_version_id": first_form["id"]})
    assert response.status_code == 422
    assert "campo opcional desabilitado" in response.json()["detail"]

    assert client.patch(f"/admin/orgs/{first[0]}", json={"ativo": False}).status_code == 200
    assert client.get(paths[0]).status_code == 404
    assert client.get(f"{paths[0]}/draft").status_code == 200
    assert client.put(f"{paths[0]}/draft", json={"questions": [], "hidden_fields": []}).status_code == 200
    assert client.post(f"{paths[0]}/publish", json={"questions": [], "hidden_fields": []}).status_code == 200


def test_create_org_generates_unique_slug_automatically(client):
    first = client.post(
        "/admin/orgs",
        json={"nome": "Secretaria Municipal de Assistência Social", "sigla": "SMAS"},
    )
    assert first.status_code == 201, first.text
    assert first.json()["slug"] == "smas"

    duplicate = client.post(
        "/admin/orgs",
        json={"nome": "Outra Secretaria", "sigla": "SMAS"},
    )
    assert duplicate.status_code == 201, duplicate.text
    assert duplicate.json()["slug"] == "smas-2"

    without_sigla = client.post(
        "/admin/orgs",
        json={"nome": "Órgão de Saúde Pública"},
    )
    assert without_sigla.status_code == 201, without_sigla.text
    assert without_sigla.json()["slug"] == "orgao-de-saude-publica"
