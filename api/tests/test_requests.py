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


def test_gestor_can_read_and_create_requests_only_in_assigned_org(client, monkeypatch):
    org_id, unit_id, type_id = _create_catalog(client, slug="org-a", nome="Orgao A")
    other_org_id, other_unit_id, other_type_id = _create_catalog(
        client, slug="org-b", nome="Orgao B"
    )

    first = client.post("/requests", json=_payload(org_id, unit_id, type_id))
    assert first.status_code == 201
    identity = "gestor@prefeitura.rio"
    other_payload = _payload(other_org_id, other_unit_id, other_type_id)
    with _client_as(monkeypatch, identity) as preenchedor:
        previous = preenchedor.post("/requests", json=other_payload)
        assert previous.status_code == 201, previous.text

    _restore_admin(monkeypatch)

    added = client.post(
        f"/admin/orgs/{org_id}/gestores", json={"email": identity}
    )
    assert added.status_code == 200, added.text

    with _client_as(monkeypatch, identity) as gestor:
        me = gestor.get("/me")
        assert me.status_code == 200
        assert me.json()["role"] == "gestor"
        assert [org["id"] for org in me.json()["orgs"]] == [org_id]

        listed = gestor.get("/requests")
        assert listed.status_code == 200
        first_path = f"/requests/{first.json()['id']}"
        previous_path = f"/requests/{previous.json()['id']}"
        assert [request["id"] for request in listed.json()] == [first.json()["id"]]
        assert gestor.get(first_path).status_code == 200
        assert gestor.get(previous_path).status_code == 403
        assert gestor.post("/requests", json=_payload(org_id, unit_id, type_id)).status_code == 201
        assert gestor.post("/requests", json=other_payload).status_code == 403
        assert gestor.patch(f"{first_path}/status", json={"status": "FEITO"}).status_code == 403
        assert gestor.get(first_path).json()["status"] == "PENDENTE"

        forbidden_admin = gestor.post(
            "/admin/orgs", json={"slug": "nope", "nome": "Nope", "sigla": "N"}
        )
        assert forbidden_admin.status_code == 403

        for resource, item_id in (("units", unit_id), ("professional-types", type_id)):
            path = f"/admin/orgs/{org_id}/{resource}"
            assert gestor.get(f"/orgs/{org_id}/{resource}").status_code == 200
            assert gestor.get(path).status_code == 403
            assert gestor.post(path, json={"nome": "Novo item"}).status_code == 403
            assert gestor.patch(f"{path}/{item_id}", json={"ativo": False}).status_code == 403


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


def test_org_admin_permissions_and_revocation(client, monkeypatch):
    first = _create_catalog(client, slug="org-a", nome="Órgão A")
    second = _create_catalog(client, slug="org-b", nome="Órgão B")
    first_id, second_id = first[0], second[0]
    requests = [client.post("/requests", json=_payload(*parts)).json() for parts in (first, second)]
    endpoint = f"/admin/orgs/{first_id}/administradores"
    identity = "adm-orgao@prefeitura.rio"
    assert client.post(endpoint, json={"email": identity}).status_code == 200
    user_id = client.get(endpoint).json()[0]["user_id"]
    gestor_added = client.post(f"/admin/orgs/{first_id}/gestores", json={"email": "gestor-org@prefeitura.rio"})
    assert gestor_added.status_code == 200
    gestor_id = gestor_added.json()["user_id"]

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
        assert admin.get(f"/orgs/{first_id}/form/draft").status_code == 403
        assert admin.put(f"/orgs/{first_id}/form/draft", json={"questions": []}).status_code == 403
        assert admin.post(f"/orgs/{first_id}/form/publish", json={"questions": []}).status_code == 403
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


def test_mixed_org_roles_grant_status_and_catalog_permissions_per_org(client, monkeypatch):
    administered = _create_catalog(client, slug="org-a", nome="Órgão A")
    managed = _create_catalog(client, slug="org-b", nome="Órgão B")
    identity = "admin-e-gestor@prefeitura.rio"
    admin_org_id, managed_org_id = administered[0], managed[0]
    assert client.post(f"/admin/orgs/{admin_org_id}/administradores", json={"email": identity}).status_code == 200
    direct = client.post(f"/admin/orgs/{admin_org_id}/gestores", json={"email": identity})
    assert direct.status_code == 200
    assert client.post(f"/admin/orgs/{managed_org_id}/gestores", json={"email": identity}).status_code == 200

    with _client_as(monkeypatch, identity) as user:
        me = user.get("/me").json()
        assert me["perfil"] == "admin_orgao"
        assert user.get("/admin/users").status_code == 403
        assert user.patch(f"/admin/users/{direct.json()['user_id']}", json={"role": "admin"}).status_code == 403
        assert [org["id"] for org in me["orgs"]] == [admin_org_id, managed_org_id]
        assert [org["id"] for org in me["orgaos_administrados"]] == [admin_org_id]
        assert me["pode_solicitar_para_qualquer_orgao"] is False
        created = [user.post("/requests", json=_payload(*catalog)) for catalog in (administered, managed)]
        assert [response.status_code for response in created] == [201, 201]
        request_ids = [response.json()["id"] for response in created]
        assert {record["id"] for record in user.get("/requests").json()} == set(request_ids)
        for request_id, expected in zip(request_ids, (200, 403), strict=True):
            path = f"/requests/{request_id}"
            assert user.get(path).status_code == 200
            assert user.patch(f"{path}/status", json={"status": "FEITO"}).status_code == expected

        for resource in ("units", "professional-types"):
            payload = {"nome": "Novo item"}
            assert user.post(f"/admin/orgs/{admin_org_id}/{resource}", json=payload).status_code == 201
            assert user.post(f"/admin/orgs/{managed_org_id}/{resource}", json=payload).status_code == 403

    _restore_admin(monkeypatch)
    user_id = direct.json()["user_id"]
    inactive, *_ = _create_catalog(client, slug="org-inativo", nome="Órgão inativo")
    assert client.post(f"/admin/orgs/{inactive}/administradores", json={"email": identity}).status_code == 200
    assert client.post(f"/admin/orgs/{inactive}/gestores", json={"email": identity}).status_code == 200
    assert client.patch(f"/admin/orgs/{inactive}", json={"ativo": False}).status_code == 200

    users = client.get("/admin/users").json()
    listed = next(user for user in users if user["id"] == user_id)
    assert listed["role"] == "preenchedor"
    assert listed["perfil"] == me["perfil"]
    assert listed["orgs"] == me["orgs"]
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
        assert me["perfil"] == "gestor"
        assert me["orgaos_administrados"] == []
        assert [org["id"] for org in me["orgs"]] == [admin_org_id, managed_org_id]
        assert user.get(f"/requests/{request_ids[0]}").status_code == 200
        assert user.patch(f"/requests/{request_ids[0]}/status", json={"status": "FEITO"}).status_code == 403

    _restore_admin(monkeypatch)
    for org_id in (admin_org_id, managed_org_id):
        assert client.delete(f"/admin/orgs/{org_id}/gestores/{user_id}").status_code == 200
    assert client.get("/admin/users?limit=1").json()[0] == {
        **listed, "perfil": "preenchedor", "orgaos_administrados": [], "orgs": [],
    }


def test_publish_preserves_historical_labels_and_rejects_stale_submissions(client, monkeypatch):
    org = _create_catalog(client)
    other = _create_catalog(client, slug="other", nome="Outro")
    path = f"/orgs/{org[0]}/form"
    question = {"id": "setor", "label": "Setor", "type": "text", "required": True}
    draft = {"questions": [question]}
    legacy = client.post("/requests", json=_payload(*org)).json()
    assert client.post(f"/admin/orgs/{org[0]}/gestores", json={"email": "local@prefeitura.rio"}).status_code == 200

    with _client_as(monkeypatch, "local@prefeitura.rio") as gestor:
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
        "Gestor local",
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
