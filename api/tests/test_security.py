from __future__ import annotations

from contextlib import closing

import json
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient

from app.auth import _CachedGoogleRequest
from app.db import connect
from app.routers.requests import sanitize_csv_cell

_VALID_JWT_SHAPE = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlMTIzNDU2Nzg5MA"


def _make_app_client(tmp_path, monkeypatch, **env_overrides):
    defaults = {
        "CADASTRO_ENV": "test",
        "CADASTRO_DB": str(tmp_path / "sec.sqlite"),
        "CADASTRO_NOAUTH": "0",
        "CADASTRO_GOOGLE_CLIENT_ID": "test-client.apps.googleusercontent.com",
        "CADASTRO_CORS_ORIGINS": "http://localhost:5173",
        "CADASTRO_BOOTSTRAP_ADMIN": "",
        "CADASTRO_ALLOWED_EMAILS": "",
        "CADASTRO_DOCS_ENABLED": "0",
        "CADASTRO_MAX_BODY_BYTES": "262144",
        "CADASTRO_RATE_LIMIT_PER_MINUTE": "0",
        "CADASTRO_WRITE_RATE_LIMIT_PER_MINUTE": "0",
    }
    defaults.update(env_overrides)
    for key, value in defaults.items():
        monkeypatch.setenv(key, value)

    from app.config import get_settings

    get_settings.cache_clear()

    from app.main import create_app

    return TestClient(create_app())


@pytest.mark.parametrize("env", ["prod", "production"])
@pytest.mark.parametrize("flag", ["CADASTRO_NOAUTH", "CADASTRO_EMAIL_LOGIN"])
def test_startup_blocks_insecure_login_modes_in_production(tmp_path, monkeypatch, env, flag):
    with pytest.raises(RuntimeError, match=f"{flag}=1 nao e permitido em producao"):
        _make_app_client(tmp_path, monkeypatch, CADASTRO_ENV=env, **{flag: "1"})


@pytest.mark.parametrize(
    "origins",
    [
        "",
        "http://localhost:5173",
        "http://cadastro-pcps.prefeitura.rio",
        "https://smas.enzostana.space",
        "https://cadastro-pcps.prefeitura.rio,http://localhost:5173",
    ],
)
def test_startup_validates_cors_origins_in_production(tmp_path, monkeypatch, origins):
    with pytest.raises(RuntimeError, match="CADASTRO_CORS_ORIGINS"):
        _make_app_client(
            tmp_path,
            monkeypatch,
            CADASTRO_ENV="production",
            CADASTRO_CORS_ORIGINS=origins,
        )


def test_startup_accepts_https_production_cors_origin(tmp_path, monkeypatch):
    with _make_app_client(
        tmp_path,
        monkeypatch,
        CADASTRO_ENV="production",
        CADASTRO_CORS_ORIGINS="https://cadastro-pcps.prefeitura.rio",
    ) as prod_client:
        assert prod_client.get("/health").status_code == 200


def test_startup_requires_google_client_id_when_auth_enabled(tmp_path, monkeypatch):
    with pytest.raises(RuntimeError, match="CADASTRO_GOOGLE_CLIENT_ID"):
        _make_app_client(tmp_path, monkeypatch, CADASTRO_NOAUTH="0", CADASTRO_GOOGLE_CLIENT_ID="")


def test_auth_rejects_missing_or_unknown_sessions(tmp_path, monkeypatch):
    with _make_app_client(tmp_path, monkeypatch) as auth_client:
        assert auth_client.get("/me").status_code == 401
        assert auth_client.get("/me", headers={"Authorization": "Basic abc"}).status_code == 401
        assert auth_client.get("/me", headers={"Authorization": "Bearer   "}).status_code == 401
        assert auth_client.get("/me", headers={"Authorization": "Bearer desconhecido"}).status_code == 401
        assert auth_client.get("/me", headers={"Authorization": f"Bearer {'a' * 5000}"}).status_code == 401


def test_google_login_creates_sqlite_session_and_logout_revokes_it(tmp_path, monkeypatch):
    def fake_verify(token, _req, audience, **_kwargs):
        assert audience == "test-client.apps.googleusercontent.com"
        mapping = {
            f"{_VALID_JWT_SHAPE}1": {
                "email": "servidora@prefeitura.rio",
                "email_verified": True,
                "hd": "prefeitura.rio",
                "name": "Servidora",
            },
            f"{_VALID_JWT_SHAPE}2": {
                "email": "servidora@prefeitura.rio",
                "email_verified": False,
                "hd": "prefeitura.rio",
            },
            f"{_VALID_JWT_SHAPE}3": {
                "email": "externo@gmail.com",
                "email_verified": True,
            },
            f"{_VALID_JWT_SHAPE}4": {
                "email": "servidora@prefeitura.rio",
                "email_verified": True,
            },
            f"{_VALID_JWT_SHAPE}5": {
                "email": "servidora@prefeitura.rio",
                "email_verified": True,
                "hd": "outro.dominio",
            },
            f"{_VALID_JWT_SHAPE}6": {
                "email": "chefe@prefeitura.rio",
                "email_verified": True,
                "hd": "prefeitura.rio",
                "name": "Chefe",
            },
        }
        if token not in mapping:
            raise ValueError("invalid signature")
        return dict(mapping[token])

    monkeypatch.setattr("app.auth.id_token.verify_oauth2_token", fake_verify)

    with _make_app_client(
        tmp_path, monkeypatch, CADASTRO_BOOTSTRAP_ADMIN="chefe@prefeitura.rio",
    ) as auth_client:
        def login(suffix):
            return auth_client.post("/auth/google", json={"credential": f"{_VALID_JWT_SHAPE}{suffix}"})

        assert login("9").status_code == 401
        assert login("2").status_code == 403
        bad_gmail = login("3")
        assert bad_gmail.status_code == 403 and bad_gmail.json()["detail"] == "dominio nao autorizado"
        no_hd = login("4")
        assert no_hd.status_code == 403 and no_hd.json()["detail"] == "dominio nao autorizado"
        wrong_hd = login("5")
        assert wrong_hd.status_code == 403 and wrong_hd.json()["detail"] == "dominio nao autorizado"
        assert auth_client.post("/auth/google", json={"credential": "nao-e-jwt-valido"}).status_code == 401

        admin_ok = login("6")
        assert admin_ok.status_code == 200
        admin_me = auth_client.get("/me", headers={"Authorization": f"Bearer {admin_ok.json()['token']}"})
        assert admin_me.status_code == 200
        assert admin_me.json()["role"] == "admin"

        ok = login("1")
        assert ok.status_code == 200
        token = ok.json()["token"]
        headers = {"Authorization": f"Bearer {token}"}
        me = auth_client.get("/me", headers=headers)
        assert me.status_code == 200
        assert me.json()["email"] == "servidora@prefeitura.rio"

        with connect() as db:
            stored = db.execute("SELECT token_hash, verified FROM sessions WHERE user_id = (SELECT id FROM users WHERE email = ?)", ("servidora@prefeitura.rio",)).fetchall()
            assert len(stored) == 1 and stored[0]["token_hash"] != token and stored[0]["verified"] == 1
            db.execute("UPDATE sessions SET expires_at = 1")
        assert auth_client.get("/me", headers=headers).status_code == 401

        token = login("1").json()["token"]
        headers = {"Authorization": f"Bearer {token}"}
        assert auth_client.post("/auth/logout", headers=headers).status_code == 204
        assert auth_client.get("/me", headers=headers).status_code == 401

        token = login("1").json()["token"]
        with connect() as db:
            db.execute("UPDATE users SET ativo = 0 WHERE email = ?", ("servidora@prefeitura.rio",))
        blocked = auth_client.get("/me", headers={"Authorization": f"Bearer {token}"})
        assert blocked.status_code == 403
        assert blocked.json()["detail"] == "usuario inativo"


def test_google_panel_requires_master_authorization(tmp_path, monkeypatch, legacy_gestor):
    emails = {
        "1": "gdados.smas@prefeitura.rio",
        "2": "solicitante@prefeitura.rio",
        "3": "preenchedor-autorizado@prefeitura.rio",
        "4": "admin-orgao@prefeitura.rio",
    }

    def fake_verify(token, *_args, **_kwargs):
        return {"email": emails[token[-1]], "email_verified": True, "hd": "prefeitura.rio"}

    monkeypatch.setattr("app.auth.id_token.verify_oauth2_token", fake_verify)

    with _make_app_client(
        tmp_path, monkeypatch, CADASTRO_BOOTSTRAP_ADMIN=emails["1"],
    ) as auth_client:
        def login(suffix, *, panel=True):
            route = "/auth/google/painel" if panel else "/auth/google"
            return auth_client.post(route, json={"credential": f"{_VALID_JWT_SHAPE}{suffix}"})

        def session_headers(response):
            assert response.status_code == 200, response.text
            return {"Authorization": f"Bearer {response.json()['token']}"}

        blocked = login("2")
        assert blocked.status_code == 403
        assert blocked.json()["detail"] == "conta nao autorizada para o painel"
        with connect() as db:
            assert db.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0
            assert db.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 0

        requester = session_headers(login("2", panel=False))
        assert auth_client.get("/me", headers=requester).json()["perfil"] == "preenchedor"
        assert auth_client.get("/admin/users", headers=requester).status_code == 403
        assert login("2").status_code == 403

        master = session_headers(login("1"))
        me = auth_client.get("/me", headers=master).json()
        assert (me["email"], me["perfil"]) == (emails["1"], "master")
        org = auth_client.post("/admin/orgs", json={"nome": "Secretaria Teste", "slug": "teste"}, headers=master)
        assert org.status_code == 201, org.text
        org_id = org.json()["id"]
        details = auth_client.get(f"/admin/orgs/{org_id}", headers=master)
        assert details.status_code == 200, details.text
        assert details.json()["org"] == org.json()

        gestor_route = f"/admin/orgs/{org_id}/gestores"
        gestor = auth_client.post(gestor_route, json={"email": emails["2"]}, headers=master)
        assert gestor.status_code == 410
        user_id = legacy_gestor(emails["2"], org_id, painel_autorizado=True)
        assert login("2").status_code == 403
        assert auth_client.get("/me", headers=requester).json()["perfil"] == "preenchedor"
        assert login("2", panel=False).status_code == 200

        org_admin = auth_client.post(
            f"/admin/orgs/{org_id}/administradores", json={"email": emails["4"]}, headers=master,
        )
        assert org_admin.status_code == 200
        assert auth_client.post(
            f"/admin/orgs/{org_id}/administradores",
            json={"email": "externo@gmail.com"},
            headers=master,
        ).status_code == 403
        with connect() as db:
            welcome = db.execute(
                "SELECT recipient, perfil FROM user_welcome_mail WHERE recipient = ?",
                (emails["4"],),
            ).fetchone()
            assert welcome is not None and tuple(welcome) == (emails["4"], "admin_orgao")
        inactive_org = auth_client.post(
            "/admin/orgs", json={"nome": "Secretaria Inativa", "slug": "inativa"}, headers=master,
        ).json()
        assert auth_client.patch(
            f"/admin/orgs/{inactive_org['id']}", json={"ativo": False}, headers=master,
        ).status_code == 200
        assert auth_client.post(
            f"/admin/orgs/{inactive_org['id']}/administradores",
            json={"email": emails["4"]},
            headers=master,
        ).status_code == 400
        org_admin_session = session_headers(login("4"))
        assert auth_client.get("/me", headers=org_admin_session).json()["perfil"] == "admin_orgao"

        created = auth_client.post(
            "/admin/users", json={"email": emails["3"]}, headers=master,
        )
        assert created.status_code == 201, created.text
        approved = session_headers(login("3"))
        assert auth_client.get("/me", headers=approved).json()["perfil"] == "preenchedor"

        assert auth_client.patch(
            f"/admin/users/{user_id}", json={"painel_autorizado": False}, headers=master,
        ).status_code == 200
        unlink = auth_client.delete(f"{gestor_route}/{user_id}", headers=master)
        assert unlink.status_code == 200
        assert login("2").status_code == 403
        assert auth_client.get("/me", headers=requester).json()["perfil"] == "preenchedor"

        assert auth_client.patch(
            f"/admin/users/{user_id}", json={"painel_autorizado": True}, headers=requester,
        ).status_code == 403
        authorized = auth_client.patch(
            f"/admin/users/{user_id}", json={"painel_autorizado": True}, headers=master,
        )
        assert authorized.status_code == 200 and authorized.json()["painel_autorizado"] is True
        assert login("2").status_code == 200
        assert auth_client.patch(
            f"/admin/users/{user_id}", json={"painel_autorizado": False}, headers=master,
        ).status_code == 200
        assert login("2").status_code == 403

        deactivated = auth_client.patch(
            f"/admin/users/{created.json()['id']}", json={"ativo": False}, headers=master,
        )
        assert deactivated.status_code == 200
        assert login("3").status_code == 403
        assert auth_client.get("/me", headers=approved).status_code == 401


def test_google_allowed_emails_allowlist(tmp_path, monkeypatch):
    def fake_verify(token, *_args, **_kwargs):
        mapping = {
            f"{_VALID_JWT_SHAPE}1": {
                "email": "gdados.smas@prefeitura.rio",
                "email_verified": True,
                "hd": "prefeitura.rio",
            },
            f"{_VALID_JWT_SHAPE}2": {
                "email": "Convidado@Gmail.com",
                "email_verified": True,
                "name": "Convidado",
            },
            f"{_VALID_JWT_SHAPE}3": {
                "email": "convidado@gmail.com",
                "email_verified": False,
            },
            f"{_VALID_JWT_SHAPE}4": {
                "email": "externo@gmail.com",
                "email_verified": True,
            },
        }
        return dict(mapping[token])

    monkeypatch.setattr("app.auth.id_token.verify_oauth2_token", fake_verify)

    with _make_app_client(
        tmp_path,
        monkeypatch,
        CADASTRO_BOOTSTRAP_ADMIN="gdados.smas@prefeitura.rio",
        CADASTRO_ALLOWED_EMAILS="  Convidado@gmail.com ",
    ) as auth_client:
        def login(suffix, *, panel=True):
            route = "/auth/google/painel" if panel else "/auth/google"
            return auth_client.post(route, json={"credential": f"{_VALID_JWT_SHAPE}{suffix}"})

        # Unverified allowlisted email and non-allowlisted external email remain blocked.
        assert login("3", panel=False).status_code == 403
        assert login("4", panel=False).status_code == 403
        assert login("4", panel=True).status_code == 403

        # Allowlisted email without hd can use /auth/google, but still needs panel authorization.
        assert login("2", panel=True).status_code == 403
        assert login("2", panel=True).json()["detail"] == "conta nao autorizada para o painel"
        cadastro_login = login("2", panel=False)
        assert cadastro_login.status_code == 200
        assert cadastro_login.json()["email"] == "convidado@gmail.com"

        # Master authorizes the allowlisted account for the panel.
        master_token = login("1", panel=True).json()["token"]
        master = {"Authorization": f"Bearer {master_token}"}
        users = auth_client.get("/admin/users", headers=master).json()
        guest = next(u for u in users if u["email"] == "convidado@gmail.com")
        auth_patch = auth_client.patch(
            f"/admin/users/{guest['id']}",
            json={"painel_autorizado": True},
            headers=master,
        )
        assert auth_patch.status_code == 200

        panel_login = login("2", panel=True)
        assert panel_login.status_code == 200
        me = auth_client.get("/me", headers={"Authorization": f"Bearer {panel_login.json()['token']}"})
        assert me.status_code == 200
        assert me.json()["email"] == "convidado@gmail.com"


def test_email_login_validates_domain_and_never_grants_management(tmp_path, monkeypatch):
    with _make_app_client(
        tmp_path, monkeypatch, CADASTRO_EMAIL_LOGIN="1", CADASTRO_BOOTSTRAP_ADMIN="chefe@prefeitura.rio",
    ) as auth_client:
        assert auth_client.post("/auth/email", json={"email": "externo@gmail.com"}).status_code == 403
        assert auth_client.post("/auth/email", json={"email": "sem-arroba"}).status_code == 401

        ok = auth_client.post("/auth/email", json={"email": " Chefe@Prefeitura.Rio "})
        assert ok.status_code == 200
        me = auth_client.get("/me", headers={"Authorization": f"Bearer {ok.json()['token']}"})
        assert me.json()["email"] == "chefe@prefeitura.rio"
        assert me.json()["role"] == "preenchedor"
        assert auth_client.get(
            "/admin/orgs", headers={"Authorization": f"Bearer {ok.json()['token']}"},
        ).status_code in {403, 404}


def test_email_login_disabled_by_default(tmp_path, monkeypatch):
    with _make_app_client(tmp_path, monkeypatch) as auth_client:
        assert auth_client.post("/auth/email", json={"email": "a@prefeitura.rio"}).status_code == 404


def test_public_catalog_and_workspace_ticket_auth(tmp_path, monkeypatch):
    import base64
    import hashlib
    import hmac
    import time

    secret = "segredo-super-forte-ponte-apps-script"

    def make_ticket(payload: dict, key: str = secret) -> str:
        raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        body = base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")
        sig = (
            base64.urlsafe_b64encode(hmac.new(key.encode("utf-8"), body.encode("ascii"), hashlib.sha256).digest())
            .rstrip(b"=")
            .decode("ascii")
        )
        return f"{body}.{sig}"

    with _make_app_client(
        tmp_path, monkeypatch, CADASTRO_WORKSPACE_TICKET_SECRET=secret,
    ) as auth_client:
        # Catálogo público carrega sem token (para /cadastro abrir direto no formulário)
        assert auth_client.get("/orgs").status_code == 200
        # Escrita de solicitações continua protegida
        assert auth_client.post("/requests", json={}).status_code == 401

        now = int(time.time())
        bad_sig = make_ticket({"email": "servidora@prefeitura.rio", "exp": now + 60}, key="errado")
        assert auth_client.post("/auth/workspace-ticket", json={"ticket": bad_sig}).status_code == 401

        expired = make_ticket({"email": "servidora@prefeitura.rio", "exp": now - 10})
        assert auth_client.post("/auth/workspace-ticket", json={"ticket": expired}).status_code == 401

        gmail = make_ticket({"email": "externo@gmail.com", "exp": now + 60})
        r_gmail = auth_client.post("/auth/workspace-ticket", json={"ticket": gmail})
        assert r_gmail.status_code == 403 and r_gmail.json()["detail"] == "dominio nao autorizado"

        valid = make_ticket({"email": "servidora@prefeitura.rio", "exp": now + 60})
        ok = auth_client.post("/auth/workspace-ticket", json={"ticket": valid})
        assert ok.status_code == 200
        me = auth_client.get("/me", headers={"Authorization": f"Bearer {ok.json()['token']}"})
        assert me.status_code == 200 and me.json()["email"] == "servidora@prefeitura.rio"


def test_cached_google_request_caches_certs_by_max_age():
    session = MagicMock()
    raw_response = SimpleNamespace(
        status_code=200,
        headers={"Cache-Control": "public, max-age=180"},
        content=b'{"kid":"cert"}',
    )
    session.request.return_value = raw_response

    transport = _CachedGoogleRequest(session=session)
    first = transport("https://www.googleapis.com/robot/v1/metadata/x509/example", method="GET")
    second = transport("https://www.googleapis.com/robot/v1/metadata/x509/example", method="GET")

    assert first is second
    assert session.request.call_count == 1
    assert session.request.call_args.kwargs["timeout"] == 5


def test_rate_limiting_enforces_general_and_write_limits(tmp_path, monkeypatch):
    with _make_app_client(
        tmp_path,
        monkeypatch,
        CADASTRO_NOAUTH="1",
        CADASTRO_DEV_EMAIL="admin@prefeitura.rio",
        CADASTRO_BOOTSTRAP_ADMIN="admin@prefeitura.rio",
        CADASTRO_RATE_LIMIT_PER_MINUTE="5",
        CADASTRO_WRITE_RATE_LIMIT_PER_MINUTE="2",
    ) as limited:
        assert limited.post("/admin/orgs", json={"nome": "Orgao Um", "sigla": "OU"}).status_code == 201
        assert limited.post("/admin/orgs", json={"nome": "Orgao Dois", "sigla": "OD"}).status_code == 201
        third_write = limited.post("/admin/orgs", json={"nome": "Orgao Tres", "sigla": "OT"})
        assert third_write.status_code == 429
        assert "Retry-After" in third_write.headers

        assert limited.get("/health").status_code == 200
        assert limited.get("/health").status_code == 200
        sixth_total = limited.get("/health")
        assert sixth_total.status_code == 429


def test_max_body_size_rejects_oversized_payload(tmp_path, monkeypatch):
    with _make_app_client(
        tmp_path,
        monkeypatch,
        CADASTRO_NOAUTH="1",
        CADASTRO_DEV_EMAIL="admin@prefeitura.rio",
        CADASTRO_BOOTSTRAP_ADMIN="admin@prefeitura.rio",
        CADASTRO_MAX_BODY_BYTES="2048",
    ) as small_limit:
        huge = json.dumps({"nome": "A" * 3000}).encode("utf-8")
        response = small_limit.post(
            "/admin/orgs",
            content=huge,
            headers={"Content-Type": "application/json"},
        )
        assert response.status_code == 413


def test_security_headers_docs_disabled_and_422_strips_pii(client):
    assert client.get("/docs").status_code == 404
    assert client.get("/openapi.json").status_code == 404

    me_res = client.get("/me")
    assert me_res.headers["x-content-type-options"] == "nosniff"
    assert me_res.headers["x-frame-options"] == "DENY"
    assert me_res.headers["cache-control"] == "no-store"
    assert "default-src 'none'" in me_res.headers["content-security-policy"]

    org = client.post("/admin/orgs", json={"nome": "Orgao Seg", "sigla": "SEG"}).json()
    unit = client.post(f"/admin/orgs/{org['id']}/units", json={"nome": "Unidade 1"}).json()
    ptype = client.post(f"/admin/orgs/{org['id']}/professional-types", json={"nome": "Assistente"}).json()

    invalid_cpf = "11122233344"
    res = client.post(
        "/requests",
        json={
            "org_id": org["id"],
            "unit_id": unit["id"],
            "professional_type_id": ptype["id"],
            "nome_completo": "Maria Teste",
            "email": "maria@prefeitura.rio",
            "cpf": invalid_cpf,
        },
    )
    assert res.status_code == 422
    assert invalid_cpf not in res.text
    assert "input" not in res.json()["detail"][0]


def test_validation_hardening_respostas_extras_dates_whitespace_and_duplicate_patch(client):
    org = client.post("/admin/orgs", json={"nome": "Orgao Val", "sigla": "VAL"}).json()
    unit_a = client.post(f"/admin/orgs/{org['id']}/units", json={"nome": "Unidade A"}).json()
    unit_b = client.post(f"/admin/orgs/{org['id']}/units", json={"nome": "Unidade B"}).json()
    ptype_a = client.post(f"/admin/orgs/{org['id']}/professional-types", json={"nome": "Tipo A"}).json()
    ptype_b = client.post(f"/admin/orgs/{org['id']}/professional-types", json={"nome": "Tipo B"}).json()

    # Duplicate rename via PATCH must return 409 instead of 500
    assert client.patch(f"/admin/orgs/{org['id']}/units/{unit_b['id']}", json={"nome": "Unidade A"}).status_code == 409
    assert (
        client.patch(f"/admin/orgs/{org['id']}/professional-types/{ptype_b['id']}", json={"nome": "Tipo A"}).status_code
        == 409
    )

    # Whitespace-only nome_completo rejected
    base = {
        "org_id": org["id"],
        "unit_id": unit_a["id"],
        "professional_type_id": ptype_a["id"],
        "nome_completo": "   ",
        "email": "maria@prefeitura.rio",
    }
    assert client.post("/requests", json=base).status_code == 422

    # Future or malformed birth date rejected
    assert client.post("/requests", json={**base, "nome_completo": "Maria Silva", "data_nascimento": "2999-01-01"}).status_code == 422
    assert client.post("/requests", json={**base, "nome_completo": "Maria Silva", "data_nascimento": "not-a-date"}).status_code == 422

    # Oversized respostas_extras rejected at Pydantic layer before DB lock
    too_many_keys = {f"k{i}": "v" for i in range(101)}
    assert (
        client.post("/requests", json={**base, "nome_completo": "Maria Silva", "respostas_extras": too_many_keys}).status_code
        == 422
    )
    too_long_value = {"q1": "x" * 2001}
    assert (
        client.post("/requests", json={**base, "nome_completo": "Maria Silva", "respostas_extras": too_long_value}).status_code
        == 422
    )


def test_status_feito_por_cannot_be_spoofed_and_pagination_works(client):
    org = client.post("/admin/orgs", json={"nome": "Orgao Pag", "sigla": "PAG"}).json()
    unit = client.post(f"/admin/orgs/{org['id']}/units", json={"nome": "Unidade P"}).json()
    ptype = client.post(f"/admin/orgs/{org['id']}/professional-types", json={"nome": "Tipo P"}).json()

    created_ids = []
    for idx in range(3):
        res = client.post(
            "/requests",
            json={
                "org_id": org["id"],
                "unit_id": unit["id"],
                "professional_type_id": ptype["id"],
                "nome_completo": f"Servidor Teste {idx}",
                "email": f"servidor{idx}@prefeitura.rio",
            },
        )
        assert res.status_code == 201
        created_ids.append(res.json()["id"])

    patched = client.patch(
        f"/requests/{created_ids[0]}/status",
        json={"status": "FEITO", "feito_por": "outro-admin@prefeitura.rio"},
    )
    assert patched.status_code == 200
    assert patched.json()["feito_por"] == "admin@prefeitura.rio"

    page1 = client.get("/requests?limit=2&offset=0").json()
    page2 = client.get("/requests?limit=2&offset=2").json()
    assert len(page1) == 2
    assert len(page2) == 1
    assert {r["id"] for r in page1 + page2} == set(created_ids)

    users_page = client.get("/admin/users?limit=1&offset=0")
    assert users_page.status_code == 200
    assert len(users_page.json()) == 1


def test_sql_injection_inputs_are_safely_handled_as_literals(client):
    org = client.post("/admin/orgs", json={"nome": "Orgao ' OR 1=1 --", "sigla": "SQL"}).json()
    assert org["nome"] == "Orgao ' OR 1=1 --"
    assert client.get("/requests/1' OR '1'='1").status_code == 422


def test_csv_cell_sanitization_neutralizes_formula_prefixes():
    assert sanitize_csv_cell("=HYPERLINK(\"http://example.com\")").startswith("'")
    assert sanitize_csv_cell("+SUM(A1:A2)").startswith("'")
    assert sanitize_csv_cell("-2+3").startswith("'")
    assert sanitize_csv_cell("@SUM(1,2)").startswith("'")
    assert sanitize_csv_cell("  =1+1").startswith("'")
    assert sanitize_csv_cell("\t=1+1").startswith("'")
    assert sanitize_csv_cell("Maria da Silva") == "Maria da Silva"
    assert sanitize_csv_cell(123) == 123
    assert sanitize_csv_cell(None) is None


def test_admin_user_management_and_first_google_access(tmp_path, monkeypatch, legacy_gestor):
    emails = {
        "1": "master@prefeitura.rio",
        "2": "gestor.sep@prefeitura.rio",
        "3": "primeiro.acesso@prefeitura.rio",
    }

    def fake_verify(token, *_args, **_kwargs):
        return {"email": emails[token[-1]], "email_verified": True, "hd": "prefeitura.rio"}

    monkeypatch.setattr("app.auth.id_token.verify_oauth2_token", fake_verify)
    with _make_app_client(
        tmp_path,
        monkeypatch,
        CADASTRO_ENV="staging",
        CADASTRO_NOAUTH="0",
        CADASTRO_BOOTSTRAP_ADMIN="master@prefeitura.rio",
    ) as api_client:
        # Rotas do painel exigem autenticação
        for path in ("/me", "/admin/orgs", "/admin/users", "/requests", "/requests/export?format=csv"):
            assert api_client.get(path).status_code == 401, path

        def login(suffix):
            response = api_client.post(
                "/auth/google/painel", json={"credential": f"{_VALID_JWT_SHAPE}{suffix}"},
            )
            assert response.status_code == 200, response.text
            return {"Authorization": f"Bearer {response.json()['token']}"}

        master_headers = login("1")
        assert api_client.post("/auth/password", json={"email": emails["1"], "password": "legado"}).status_code == 404
        assert api_client.post("/auth/change-password", headers=master_headers, json={}).status_code == 404
        assert api_client.post("/admin/users/1/password", headers=master_headers, json={}).status_code == 404
        assert api_client.post(
            "/admin/users", json={"email": "pessoa@externo.org.br"}, headers=master_headers,
        ).status_code == 403

        # Perfis separados na criação e alteração em /admin/users
        org = api_client.post(
            "/admin/orgs",
            json={"nome": "Secretaria Perfis", "sigla": "SPER"},
            headers=master_headers,
        ).json()
        assert api_client.post(
            "/admin/users",
            json={"email": "semorg@prefeitura.rio", "perfil": "admin_orgao"},
            headers=master_headers,
        ).status_code == 400

        gestor_user = api_client.post(
            "/admin/users",
            json={"email": emails["2"], "perfil": "gestor", "org_id": org["id"]},
            headers=master_headers,
        )
        assert gestor_user.status_code == 410, gestor_user.text
        legacy_id = legacy_gestor(emails["2"], org["id"], painel_autorizado=True)
        gdata = next(user for user in api_client.get("/admin/users", headers=master_headers).json() if user["id"] == legacy_id)
        assert gdata["perfil"] == "gestor"
        assert [item["id"] for item in gdata["orgs"]] == [org["id"]]
        assert gdata["orgaos_administrados"] == []
        assert api_client.patch(
            f"/admin/users/{legacy_id}", json={"perfil": "gestor", "org_id": org["id"]}, headers=master_headers,
        ).status_code == 410

        # Converte gestor -> admin_orgao reaproveitando o órgão e removendo papel de gestor
        as_org_admin = api_client.patch(
            f"/admin/users/{gdata['id']}",
            json={"perfil": "admin_orgao"},
            headers=master_headers,
        )
        assert as_org_admin.status_code == 200, as_org_admin.text
        assert as_org_admin.json()["perfil"] == "admin_orgao"
        assert [item["id"] for item in as_org_admin.json()["orgaos_administrados"]] == [org["id"]]
        assert as_org_admin.json()["orgs"] == []

        # Converte admin_orgao -> master (limpa vínculos) e depois -> preenchedor
        as_master = api_client.patch(
            f"/admin/users/{gdata['id']}",
            json={"perfil": "master"},
            headers=master_headers,
        )
        assert as_master.status_code == 200, as_master.text
        assert as_master.json()["perfil"] == "master"
        assert as_master.json()["role"] == "admin"
        assert as_master.json()["orgaos_administrados"] == []

        as_preenchedor = api_client.patch(
            f"/admin/users/{gdata['id']}",
            json={"perfil": "preenchedor"},
            headers=master_headers,
        )
        assert as_preenchedor.status_code == 200, as_preenchedor.text
        assert as_preenchedor.json()["perfil"] == "preenchedor"
        assert as_preenchedor.json()["role"] == "preenchedor"
        assert as_preenchedor.json()["orgs"] == []
        assert as_preenchedor.json()["orgaos_administrados"] == []

        g_headers = login("2")
        first_user = api_client.post(
            "/admin/users",
            json={
                "email": emails["3"],
                "nome": "Primeiro Acesso",
                "perfil": "admin_orgao",
                "org_id": org["id"],
            },
            headers=master_headers,
        )
        assert first_user.status_code == 201, first_user.text
        assert first_user.json()["painel_autorizado"] is True
        assert first_user.json()["must_change_password"] is False
        with connect() as db:
            row = db.execute("SELECT password_hash, cpf FROM users WHERE email = ?", (emails["3"],)).fetchone()
            assert tuple(row) == (None, None)

        # E-mail de boas-vindas apresenta o novo fluxo de entrada
        from app.completion_mail import send_next
        from app.config import get_settings as _get_settings

        sent_mails: list[tuple[str, str, str, str]] = []

        def fake_deliver(_settings, recipient, subject, text_body, html_body):
            sent_mails.append((recipient, subject, text_body, html_body))
            return "accepted"

        monkeypatch.setattr("app.completion_mail._deliver", fake_deliver)
        while send_next(_get_settings()):
            pass
        welcome = [m for m in sent_mails if m[0] == emails["3"]]
        assert len(welcome) == 1
        assert "Bem-vindo" in welcome[0][1]
        assert "Continuar com Google" in welcome[0][2]
        assert "Continuar com Google" in welcome[0][3]
        assert "tour pelo painel" not in welcome[0][2]
        assert "tour pelo painel" not in welcome[0][3]
        first_headers = login("3")
        first_me = api_client.get("/me", headers=first_headers).json()
        assert first_me["must_change_password"] is False
        assert first_me["onboarding_completed"] is False
        assert api_client.post("/me/onboarding", headers=first_headers).status_code == 204
        assert api_client.get("/me", headers=first_headers).json()["onboarding_completed"] is True

        # Master desativa (revoga sessão) e depois exclui o usuário
        deactivated = api_client.patch(
            f"/admin/users/{gdata['id']}",
            json={"ativo": False},
            headers=master_headers,
        )
        assert deactivated.status_code == 200 and deactivated.json()["ativo"] is False
        assert api_client.get("/me", headers=g_headers).status_code == 401
        assert api_client.delete(f"/admin/users/{gdata['id']}", headers=master_headers).status_code == 204

        # Histórico de eventos da solicitação
        unit = api_client.post(
            f"/admin/orgs/{org['id']}/units", json={"nome": "Unidade Eventos"}, headers=master_headers
        ).json()
        ptype = api_client.post(
            f"/admin/orgs/{org['id']}/professional-types", json={"nome": "Psicólogo"}, headers=master_headers
        ).json()
        req = api_client.post(
            "/requests",
            json={
                "org_id": org["id"],
                "unit_id": unit["id"],
                "professional_type_id": ptype["id"],
                "tipo_solicitacao": "Cadastro",
                "nome_completo": "Teste Eventos",
                "email": "eventos@prefeitura.rio",
                "declaracao_consentimento": True,
            },
            headers=master_headers,
        )
        assert req.status_code == 201
        rid = req.json()["id"]
        assert api_client.patch(
            f"/requests/{rid}/status",
            json={"status": "EM_ANDAMENTO", "obs": "Verificando dados"},
            headers=master_headers,
        ).status_code == 200
        events = api_client.get(f"/requests/{rid}/events", headers=master_headers)
        assert events.status_code == 200
        assert any(
            ev["antes"] and '"PENDENTE"' in ev["antes"] and ev["depois"] and '"EM_ANDAMENTO"' in ev["depois"]
            for ev in events.json()
        )

        # Auditoria LGPD de exportação
        exported = api_client.get("/requests/export?format=csv", headers=master_headers)
        assert exported.status_code == 200
        audit = api_client.get("/admin/audit/exports", headers=master_headers)
        assert audit.status_code == 200
        assert audit.json()[0]["actor_email"] == "master@prefeitura.rio"
        assert audit.json()[0]["export_format"] == "csv"
        assert audit.json()[0]["record_count"] >= 1

        with closing(connect()) as db, db:
            db.execute(
                "INSERT INTO request_completion_mail (request_id, recipient, status) VALUES (?, ?, 'sending')",
                (rid, "eventos@prefeitura.rio"),
            )
        assert api_client.post(f"/requests/{rid}/anonymize", headers=master_headers).status_code == 409
        with closing(connect()) as db, db:
            db.execute("UPDATE request_completion_mail SET status = 'accepted' WHERE request_id = ?", (rid,))

        # Anonimização LGPD (Master) remove PII e preserva protocolo
        anon = api_client.post(f"/requests/{rid}/anonymize", headers=master_headers)
        assert anon.status_code == 200, anon.text
        assert anon.json()["nome_completo"] == "[ANONIMIZADO]"
        assert anon.json()["email"] == "anonimizado@lgpd.local"
        assert anon.json()["cpf"] is None
        assert anon.json()["obs"] is None
        assert anon.json()["created_by_email"] == ""
        assert anon.json()["feito_por"] is None
        anon_events = api_client.get(f"/requests/{rid}/events", headers=master_headers).json()
        assert any(ev["tipo"] == "lgpd_anonymize" for ev in anon_events)
        assert "eventos@prefeitura.rio" not in str(anon_events)
        assert "Teste Eventos" not in str(anon_events)
        assert "Verificando dados" not in str(anon_events)
        assert any(ev["tipo"] == "status" and '"EM_ANDAMENTO"' in ev["depois"] for ev in anon_events)
        concluded = api_client.patch(f"/requests/{rid}/status", json={"status": "FEITO"}, headers=master_headers)
        assert concluded.status_code == 200, concluded.text
        with closing(connect()) as db:
            assert db.execute("SELECT 1 FROM request_completion_mail WHERE request_id = ?", (rid,)).fetchone() is None

        # Auditoria global de eventos (Master)
        global_events = api_client.get("/admin/audit/events?tipo=lgpd_anonymize", headers=master_headers)
        assert global_events.status_code == 200
        assert any(ev["request_id"] == rid and ev["tipo"] == "lgpd_anonymize" for ev in global_events.json())
