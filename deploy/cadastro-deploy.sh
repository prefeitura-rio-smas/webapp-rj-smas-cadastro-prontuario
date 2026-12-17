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

mkdir -p "$RELEASES_DIR" "$BACKUP_DIR"
if [[ ! -d "${DB_FILE%/*}" ]]; then
  install -d -o cadastro-api -g cadastro-api -m 0750 "${DB_FILE%/*}"
fi

# Carrega apenas o Google Client ID para o build do frontend
GOOGLE_CLIENT_ID="$(grep -E '^CADASTRO_GOOGLE_CLIENT_ID=' "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d '[:space:]' || true)"

RELEASE_DIR="$(mktemp -d "$RELEASES_DIR/$SHA.XXXXXX")"
cleanup_candidate() {
  if [[ "$(readlink -f "$CURRENT_LINK")" != "$RELEASE_DIR" ]]; then
    rm -rf "$RELEASE_DIR"
  fi
}
trap cleanup_candidate EXIT

echo "==> Baixando commit $SHA ($ENV_NAME — Web + API)"
git init -q "$RELEASE_DIR"
git -C "$RELEASE_DIR" remote add origin "$REPO_URL"
git -C "$RELEASE_DIR" fetch --depth 1 origin "$SHA"
git -C "$RELEASE_DIR" checkout -q --detach FETCH_HEAD
rm -rf "$RELEASE_DIR/.git"

echo "==> Compilando frontend (web/dist)"
(
  cd "$RELEASE_DIR/web"
  VITE_API_URL=/api VITE_GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID" npm ci --no-audit --no-fund
  VITE_API_URL=/api VITE_GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID" npm run build
  rm -rf node_modules
)

echo "==> Instalando dependencias da API (uv sync)"
(
  cd "$RELEASE_DIR/api"
  uv sync --frozen --no-dev
)

chown -R root:cadastro-api "$RELEASE_DIR"
chmod -R a+rX,go-w "$RELEASE_DIR"

PREVIOUS_TARGET=""
if [[ -L "$CURRENT_LINK" ]]; then
  PREVIOUS_TARGET="$(readlink -e "$CURRENT_LINK")"
fi

# Backup consistente do SQLite imediatamente antes da troca de release.
backup_before_deploy() (
  local backup_env age_recipients stamp temporary backup_file
  local -a old_backups
  backup_env=/etc/cadastro/backup.env
  if [[ "$ENV_NAME" == prod ]]; then
    backup_env=/etc/cadastro/backup-prod.env
  fi
  backup_env="${CADASTRO_BACKUP_ENV:-$backup_env}"
  if [[ -f "$backup_env" ]]; then
    # shellcheck disable=SC1090
    source "$backup_env"
  fi
  age_recipients="${CADASTRO_BACKUP_AGE_PUBKEY_FILE:-/etc/cadastro/backup-age.pub}"
  if [[ ! -s "$age_recipients" ]] || ! command -v age >/dev/null 2>&1; then
    echo "ERRO: backup de pre-deploy exige o binario age e os destinatarios em $age_recipients." >&2
    exit 1
  fi
  umask 077
  temporary="$(mktemp -d /tmp/cadastro-pre-deploy.XXXXXX)"
  backup_file=""
  trap 'rm -rf -- "$temporary"; if [[ -n "$backup_file" ]]; then rm -f -- "$backup_file"; fi' EXIT
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  backup_file="$(mktemp "$BACKUP_DIR/.cadastro-$ENV_NAME.XXXXXX")"
  python3 - "$DB_FILE" "$temporary/cadastro.sqlite" <<'PY'
import sqlite3, sys
from contextlib import closing
from pathlib import Path

with closing(sqlite3.connect(Path(sys.argv[1]).resolve().as_uri() + "?mode=ro", uri=True, timeout=30)) as src:
    with closing(sqlite3.connect(sys.argv[2])) as dst:
        src.backup(dst)

with closing(sqlite3.connect(sys.argv[2])) as check:
    integrity = check.execute("PRAGMA integrity_check").fetchall()
    if integrity != [("ok",)]:
        raise SystemExit(f"Falha no PRAGMA integrity_check do backup pre-deploy: {integrity}")
PY
  gzip -c "$temporary/cadastro.sqlite" | age -R "$age_recipients" > "$backup_file"
  mv -T -- "$backup_file" "$BACKUP_DIR/$ENV_NAME-$stamp-$SHA.${backup_file##*.}.sqlite.gz.age"
  backup_file=""
  # shellcheck disable=SC2012
  mapfile -t old_backups < <(ls -1t "$BACKUP_DIR/$ENV_NAME"-*.sqlite.gz.age | tail -n +15)
  for backup in "${old_backups[@]}"; do
    rm -f -- "$backup"
  done
)

if [[ -f "$DB_FILE" ]]; then
  backup_before_deploy
fi

activate_release() {
  ln -sfn "$1" "$BASE_DIR/.current-next" && mv -Tf "$BASE_DIR/.current-next" "$CURRENT_LINK"
}

check_local() {
  local url="http://127.0.0.1:$PORT"
  local path
  for _ in {1..20}; do
    if curl -fsS --max-time 3 "$url/api/health" >/dev/null 2>&1; then
      for path in /api/orgs / /cadastro /painel /manifest.webmanifest; do
        curl -fsS --max-time 5 "$url$path" >/dev/null || return 1
      done
      return 0
    fi
    sleep 1
  done
  return 1
}

activate_release "$RELEASE_DIR"
echo "==> Reiniciando $SERVICE"
if ! systemctl restart "$SERVICE" || ! check_local; then
  echo "ERRO: falha no reinicio ou na verificacao local de $SERVICE." >&2
  journalctl -u "$SERVICE" -n 40 --no-pager >&2 || true
  if [[ -n "$PREVIOUS_TARGET" ]]; then
    if activate_release "$PREVIOUS_TARGET" && systemctl restart "$SERVICE" && check_local; then
      echo "Rollback validado para $PREVIOUS_TARGET" >&2
    else
      echo "ERRO: falha ao reativar $PREVIOUS_TARGET." >&2
      journalctl -u "$SERVICE" -n 40 --no-pager >&2 || true
    fi
  else
    systemctl stop "$SERVICE" || true
    rm -f "$CURRENT_LINK"
  fi
  exit 1
fi
trap - EXIT
echo "==> Deploy Web + API $ENV_NAME ($SHA) ativo e saudavel na porta $PORT"

# Mantem as 5 releases mais recentes (preservando a atual)
CURRENT_REAL="$(readlink -f "$CURRENT_LINK")"
# shellcheck disable=SC2012
mapfile -t OLD_RELEASES < <(ls -1dt "$RELEASES_DIR"/* 2>/dev/null | tail -n +6 || true)
for dir in "${OLD_RELEASES[@]}"; do
  if [[ "$dir" != "$CURRENT_REAL" ]]; then
    rm -rf "$dir"
  fi
done
