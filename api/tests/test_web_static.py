from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from app.config import get_settings


def _make_fake_dist(tmp_path: Path) -> Path:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "icons").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><html><body>SPA</body></html>", encoding="utf-8")
    (dist / "manifest.webmanifest").write_text('{"name":"Cadastro Prontuário Social","short_name":"Cadastro PCSS"}', encoding="utf-8")
    (dist / "sw.js").write_text("self.addEventListener('install', () => {});", encoding="utf-8")
    (dist / "offline.html").write_text("<!doctype html><html><body>Offline</body></html>", encoding="utf-8")
    (dist / "assets" / "index-AbCdEf12.js").write_text("console.log('ok');", encoding="utf-8")
    (dist / "assets" / "smas-theme.css").write_text(":root{}", encoding="utf-8")
    (dist / "icons" / "icon.svg").write_text("<svg></svg>", encoding="utf-8")
    return dist


def test_unified_web_static_serves_api_spa_and_pwa_with_safe_cache_headers(tmp_path, monkeypatch):
    dist = _make_fake_dist(tmp_path)
    monkeypatch.setenv("CADASTRO_DB", str(tmp_path / "test.sqlite"))
    monkeypatch.setenv("CADASTRO_NOAUTH", "1")
    monkeypatch.setenv("CADASTRO_WEB_DIST", str(dist))
    get_settings.cache_clear()

    from app.main import create_app

    with TestClient(create_app()) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        orgs = client.get("/api/orgs")
        assert orgs.status_code == 200
        assert isinstance(orgs.json(), list)

        missing_api = client.get("/api/nao-existe")
        assert missing_api.status_code == 404

        for spa_path in ("/", "/painel", "/cadastro", "/admin", "/gestor", "/minhas-solicitacoes"):
            page = client.get(spa_path)
            assert page.status_code == 200
            assert "SPA" in page.text
            assert page.headers["cache-control"] == "no-cache"
            assert page.headers["x-content-type-options"] == "nosniff"
            assert page.headers["x-frame-options"] == "DENY"
            assert page.headers["cross-origin-opener-policy"] == "same-origin-allow-popups"
            csp = page.headers["content-security-policy"]
            assert "script-src 'self' https://accounts.google.com/gsi/client" in csp
            assert "frame-ancestors 'none'" in csp
            assert "object-src 'none'" in csp

        manifest = client.get("/manifest.webmanifest")
        assert manifest.status_code == 200
        assert "application/manifest+json" in manifest.headers["content-type"]
        assert manifest.headers["cache-control"] == "no-cache"
        assert manifest.json()["short_name"] == "Cadastro PCSS"

        sw = client.get("/sw.js")
        assert sw.status_code == 200
        assert "javascript" in sw.headers["content-type"]
        assert "no-cache" in sw.headers["cache-control"]
        assert "immutable" not in sw.headers["cache-control"]

        offline = client.get("/offline.html")
        assert offline.status_code == 200
        assert offline.headers["cache-control"] == "no-cache"

        hashed = client.get("/assets/index-AbCdEf12.js")
        assert hashed.status_code == 200
        assert "immutable" in hashed.headers["cache-control"]

        theme = client.get("/assets/smas-theme.css")
        assert theme.status_code == 200
        assert "immutable" not in theme.headers["cache-control"]

        icon = client.get("/icons/icon.svg")
        assert icon.status_code == 200
        assert "max-age=86400" in icon.headers["cache-control"]
