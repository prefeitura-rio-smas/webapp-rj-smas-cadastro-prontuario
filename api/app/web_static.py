from __future__ import annotations

import re
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

_HASHED_ASSET_RE = re.compile(r"-[A-Za-z0-9_-]{8,}\.(?:js|css|woff2)$")
_WEB_CSP = "; ".join(
    (
        "default-src 'self'",
        "script-src 'self' https://accounts.google.com/gsi/client",
        "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
        "frame-src https://accounts.google.com/gsi/",
        "connect-src 'self' https://accounts.google.com/gsi/",
        "img-src 'self' data: blob: https://*.googleusercontent.com",
        "font-src 'self'",
        "manifest-src 'self'",
        "worker-src 'self'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "object-src 'none'",
    )
)


def mount_web_app(api: FastAPI, dist_dir: str) -> FastAPI:
    """Envolve a API em /api e serve o frontend + PWA (web/dist) na mesma origem."""
    dist = Path(dist_dir).resolve()
    index_file = dist / "index.html"
    if not index_file.is_file():
        raise RuntimeError(f"CADASTRO_WEB_DIST invalido (index.html nao encontrado): {dist}")

    @asynccontextmanager
    async def combined_lifespan(_: FastAPI) -> AsyncIterator[None]:
        async with api.router.lifespan_context(api):
            yield

    root_app = FastAPI(
        title=api.title,
        version=api.version,
        lifespan=combined_lifespan,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )

    @root_app.middleware("http")
    async def web_headers(request: Request, call_next):
        response = await call_next(request)
        path = request.url.path
        if not path.startswith("/api/"):
            response.headers.setdefault("X-Content-Type-Options", "nosniff")
            response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
            response.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin-allow-popups")
            response.headers.setdefault("X-Frame-Options", "DENY")
            response.headers.setdefault("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
            response.headers.setdefault("Content-Security-Policy", _WEB_CSP)
            if "Cache-Control" not in response.headers:
                if path.startswith("/assets/") and _HASHED_ASSET_RE.search(path):
                    response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
                elif path.startswith("/icons/") or path.startswith("/assets/"):
                    response.headers["Cache-Control"] = "public, max-age=86400"
        return response

    root_app.mount("/api", api)

    assets_dir = dist / "assets"
    if assets_dir.is_dir():
        root_app.mount("/assets", StaticFiles(directory=assets_dir))

    icons_dir = dist / "icons"
    if icons_dir.is_dir():
        root_app.mount("/icons", StaticFiles(directory=icons_dir))

    @root_app.get("/manifest.webmanifest")
    async def pwa_manifest():
        manifest = dist / "manifest.webmanifest"
        if not manifest.is_file():
            raise HTTPException(status_code=404, detail="manifest nao encontrado")
        return FileResponse(
            manifest,
            media_type="application/manifest+json; charset=utf-8",
            headers={"Cache-Control": "no-cache"},
        )

    @root_app.get("/sw.js")
    async def pwa_sw():
        worker = dist / "sw.js"
        if not worker.is_file():
            raise HTTPException(status_code=404, detail="service worker nao encontrado")
        return FileResponse(
            worker,
            media_type="application/javascript; charset=utf-8",
            headers={"Cache-Control": "no-cache, no-store, must-revalidate"},
        )

    @root_app.get("/offline.html")
    async def pwa_offline():
        offline = dist / "offline.html"
        if not offline.is_file():
            raise HTTPException(status_code=404, detail="offline.html nao encontrado")
        return FileResponse(
            offline,
            media_type="text/html; charset=utf-8",
            headers={"Cache-Control": "no-cache"},
        )

    @root_app.get("/{path:path}")
    async def spa_fallback(path: str):
        if path == "api" or path.startswith("api/"):
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        return FileResponse(
            index_file,
            media_type="text/html; charset=utf-8",
            headers={"Cache-Control": "no-cache"},
        )

    return root_app
