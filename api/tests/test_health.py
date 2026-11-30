from __future__ import annotations


def test_health(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_me_provisions_bootstrap_admin(client):
    response = client.get("/me")

    assert response.status_code == 200
    data = response.json()
    assert data["email"] == "admin@prefeitura.rio"
    assert data["role"] == "super_admin"
    assert data["orgs"] == []
