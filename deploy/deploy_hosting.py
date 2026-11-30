#!/usr/bin/env python3
"""Deploy do frontend para o Firebase Hosting (API v1beta1, sem firebase-tools).

Uso local:
    CADASTRO_FIREBASE_ACCOUNT=leone.smtr@gmail.com \
    CADASTRO_FIREBASE_SITE=cadastro-prontuariosocial-staging \
    python3 deploy/deploy_hosting.py "staging 2026-11-30"

O projeto precisa existir e o site precisa estar criado (F0).
"""
from __future__ import annotations

import gzip
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

WEB = Path(__file__).resolve().parents[1] / "web" / "dist"
PROJECT = os.getenv("CADASTRO_FIREBASE_PROJECT", "cadastro-prontuario-smas")
SITE = os.getenv("CADASTRO_FIREBASE_SITE", "cadastro-prontuariosocial-staging")
ACCOUNT = os.getenv("CADASTRO_FIREBASE_ACCOUNT", "leone.smtr@gmail.com")


def token() -> str:
    cmd = ["gcloud", "auth", "print-access-token"]
    if ACCOUNT:
        cmd.append(f"--account={ACCOUNT}")
    return subprocess.check_output(cmd, text=True).strip()


def api(method: str, url: str, body: dict | None = None) -> dict:
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode() if body is not None else None,
        headers={
            "Authorization": f"Bearer {token()}",
            "Content-Type": "application/json",
            "X-Goog-User-Project": PROJECT,
        },
        method=method,
    )
    with urllib.request.urlopen(req, timeout=300) as response:
        raw = response.read().decode()
        return json.loads(raw) if raw else {}


def collect_files() -> dict[str, bytes]:
    if not WEB.is_dir():
        raise SystemExit(f"build nao encontrado: {WEB} (rode npm run build em web/)")

    files: dict[str, bytes] = {}
    for path in sorted(WEB.rglob("*")):
        if path.is_file():
            files["/" + str(path.relative_to(WEB))] = path.read_bytes()

    if "/index.html" not in files:
        raise SystemExit("web/dist/index.html nao encontrado")
    return files


def main() -> int:
    message = sys.argv[1] if len(sys.argv) > 1 else "cadastro-prontuario web deploy"
    base = f"https://firebasehosting.googleapis.com/v1beta1/projects/{PROJECT}/sites/{SITE}"

    raw = collect_files()
    blobs = {path: gzip.compress(content) for path, content in raw.items()}
    hashes = {path: hashlib.sha256(blob).hexdigest() for path, blob in blobs.items()}

    version = api("POST", f"{base}/versions", {})
    version_name = version["name"].split("/")[-1]
    print("version:", version_name, flush=True)

    populated = api("POST", f"{base}/versions/{version_name}:populateFiles", {"files": hashes})
    upload_url = populated.get("uploadUrl")
    needed = set(populated.get("uploadRequiredHashes", []))
    print(f"files={len(blobs)} need_upload={len(needed)}", flush=True)

    for path, blob in blobs.items():
        digest = hashlib.sha256(blob).hexdigest()
        if digest not in needed:
            print(" cached", path, flush=True)
            continue

        request = urllib.request.Request(
            f"{upload_url}/{digest}",
            data=blob,
            headers={
                "Authorization": f"Bearer {token()}",
                "Content-Type": "application/octet-stream",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(request, timeout=300) as response:
                print(" uploaded", path, response.status, flush=True)
        except urllib.error.HTTPError as exc:
            print(" FAIL", path, exc.code, exc.read().decode()[:300], flush=True)
            print(f"ABORTADO (versao {version_name} incompleta, site intacto)")
            return 1

    finalized = api("PATCH", f"{base}/versions/{version_name}", {"status": "FINALIZED"})
    print("finalized:", finalized.get("status"), flush=True)
    time.sleep(5)

    release = api(
        "POST",
        f"{base}/releases?versionName=sites/{SITE}/versions/{version_name}",
        {"message": message},
    )
    print("released:", release.get("name"), flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
