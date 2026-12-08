#!/usr/bin/env bash
set -euo pipefail

export PATH="/usr/local/bin:/usr/bin:/bin"

if [[ $# -ne 2 ]]; then
  echo "Uso: cadastro-deploy <staging|prod> <git-sha-40>" >&2
  exit 2
fi

ENV_NAME="$1"
SHA="$2"

case "$ENV_NAME" in
  staging)
    SERVICE="cadastro-api-staging"
    PORT="3108"
    ;;
  prod)
    SERVICE="cadastro-api"
    PORT="3107"
    ;;
  *)
    echo "Ambiente invalido: $ENV_NAME (use staging ou prod)" >&2
    exit 2
    ;;
esac

if [[ ! "$SHA" =~ ^[0-9a-f]{40}$ ]]; then
  echo "SHA invalido: $SHA (esperado hash hex de 40 caracteres)" >&2
  exit 2
fi

REPO_URL="${CADASTRO_REPO_URL:-https://github.com/prefeitura-rio-smas/webapp-rj-smas-cadastro-prontuario.git}"
BASE_DIR="/opt/cadastro/$ENV_NAME"
RELEASES_DIR="$BASE_DIR/releases"
CURRENT_LINK="$BASE_DIR/current"
ENV_FILE="/etc/cadastro/cadastro-$ENV_NAME.env"
DB_FILE="/var/lib/cadastro/$ENV_NAME/cadastro.sqlite"
BACKUP_DIR="/var/backups/cadastro"
RELEASE_DIR="$RELEASES_DIR/$SHA"
LOCK_FILE="/run/cadastro-deploy-$ENV_NAME.lock"

exec 9>"$LOCK_FILE"
flock -n 9 || {
  echo "Outro deploy de $ENV_NAME ja esta em andamento." >&2
  exit 1
}

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Arquivo de ambiente ausente: $ENV_FILE" >&2
  exit 1
fi

mkdir -p "$RELEASES_DIR" "$BACKUP_DIR" "/var/lib/cadastro/$ENV_NAME"

# Backup consistente do SQLite antes da troca de release
if [[ -f "$DB_FILE" ]]; then
  STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
  BACKUP_FILE="$BACKUP_DIR/$ENV_NAME-$STAMP-$SHA.sqlite"
  python3 - "$DB_FILE" "$BACKUP_FILE" <<'PY'
import sqlite3, sys
src = sqlite3.connect(sys.argv[1])
dst = sqlite3.connect(sys.argv[2])
try:
    src.backup(dst)
finally:
    dst.close()
    src.close()
PY
  chmod 600 "$BACKUP_FILE"
  ls -1t "$BACKUP_DIR/$ENV_NAME"-*.sqlite 2>/dev/null | tail -n +15 | xargs -r rm -f
fi

# Carrega apenas o Google Client ID para o build do frontend
GOOGLE_CLIENT_ID="$(grep -E '^CADASTRO_GOOGLE_CLIENT_ID=' "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d '[:space:]' || true)"

TMP_DIR="$(mktemp -d "$RELEASES_DIR/.build-$SHA.XXXXXX")"
cleanup_tmp() {
  rm -rf "$TMP_DIR"
}
trap cleanup_tmp EXIT

echo "==> Baixando commit $SHA ($ENV_NAME — Web + API)"
git init -q "$TMP_DIR"
git -C "$TMP_DIR" remote add origin "$REPO_URL"
git -C "$TMP_DIR" fetch --depth 1 origin "$SHA"
git -C "$TMP_DIR" checkout -q --detach FETCH_HEAD
rm -rf "$TMP_DIR/.git"

echo "==> Compilando frontend (web/dist)"
(
  cd "$TMP_DIR/web"
  VITE_API_URL=/api VITE_GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID" npm ci --no-audit --no-fund
  VITE_API_URL=/api VITE_GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID" npm run build
  rm -rf node_modules
)

rm -rf "$RELEASE_DIR"
mv "$TMP_DIR" "$RELEASE_DIR"
trap - EXIT

echo "==> Instalando dependencias da API (uv sync)"
(
  cd "$RELEASE_DIR/api"
  uv sync --frozen --no-dev
)

chown -R root:cadastro-api "$RELEASE_DIR"
chmod -R a+rX,go-w "$RELEASE_DIR"

PREVIOUS_TARGET=""
if [[ -L "$CURRENT_LINK" ]]; then
  PREVIOUS_TARGET="$(readlink -f "$CURRENT_LINK" || true)"
fi

ln -sfn "$RELEASE_DIR" "$CURRENT_LINK"
echo "==> Reiniciando $SERVICE"
systemctl restart "$SERVICE"

health_ok=0
for _ in $(seq 1 20); do
  if curl -fsS --max-time 3 "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
    health_ok=1
    break
  fi
  sleep 1
done

if [[ "$health_ok" -eq 1 ]]; then
  if curl -fsS --max-time 5 "http://127.0.0.1:$PORT/api/orgs" >/dev/null 2>&1 \
    && curl -fsS --max-time 5 "http://127.0.0.1:$PORT/" >/dev/null 2>&1 \
    && curl -fsS --max-time 5 "http://127.0.0.1:$PORT/cadastro" >/dev/null 2>&1 \
    && curl -fsS --max-time 5 "http://127.0.0.1:$PORT/painel" >/dev/null 2>&1 \
    && curl -fsS --max-time 5 "http://127.0.0.1:$PORT/manifest.webmanifest" >/dev/null 2>&1; then
    echo "==> Deploy Web + API $ENV_NAME ($SHA) ativo e saudavel na porta $PORT"
  else
    health_ok=0
  fi
fi

if [[ "$health_ok" -ne 1 ]]; then
  echo "ERRO: $SERVICE nao passou no healthcheck; iniciando rollback." >&2
  if [[ -n "$PREVIOUS_TARGET" && -d "$PREVIOUS_TARGET" ]]; then
    ln -sfn "$PREVIOUS_TARGET" "$CURRENT_LINK"
    systemctl restart "$SERVICE" || true
    echo "Rollback concluido para $PREVIOUS_TARGET" >&2
  fi
  journalctl -u "$SERVICE" -n 40 --no-pager >&2 || true
  exit 1
fi

# Mantem as 5 releases mais recentes (preservando a atual)
CURRENT_REAL="$(readlink -f "$CURRENT_LINK")"
mapfile -t OLD_RELEASES < <(ls -1dt "$RELEASES_DIR"/* 2>/dev/null | tail -n +6 || true)
for dir in "${OLD_RELEASES[@]}"; do
  if [[ "$dir" != "$CURRENT_REAL" ]]; then
    rm -rf "$dir"
  fi
done
