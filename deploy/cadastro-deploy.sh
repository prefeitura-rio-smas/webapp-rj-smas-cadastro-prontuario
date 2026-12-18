#!/usr/bin/env bash
set -euo pipefail

export PATH="/usr/local/bin:/usr/bin:/bin"

usage() {
  cat >&2 <<'EOF'
Uso:
  cadastro-deploy <staging|prod> <git-sha-40> <tarball.tar.gz>
  cadastro-deploy rollback <staging|prod>
EOF
  exit 2
}

if [[ $# -lt 2 || $# -gt 3 ]]; then
  usage
fi

MODE="deploy"
if [[ "$1" == "rollback" ]]; then
  [[ $# -eq 2 ]] || usage
  MODE="rollback"
  ENV_NAME="$2"
  SHA=""
  TARBALL_INPUT=""
else
  [[ $# -eq 3 ]] || usage
  ENV_NAME="$1"
  SHA="$2"
  TARBALL_INPUT="$3"
fi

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

BASE_DIR="/opt/cadastro/$ENV_NAME"
RELEASES_DIR="$BASE_DIR/releases"
CURRENT_LINK="$BASE_DIR/current"
ENV_FILE="/etc/cadastro/cadastro-$ENV_NAME.env"
DB_FILE="/var/lib/cadastro/$ENV_NAME/cadastro.sqlite"
BACKUP_DIR="/var/backups/cadastro"
UV_CACHE_DIR="/var/cache/cadastro-uv"
LOCK_FILE="/run/cadastro-deploy-$ENV_NAME.lock"

exec 9>"$LOCK_FILE"
flock -n 9 || {
  echo "Outro deploy de $ENV_NAME ja esta em andamento." >&2
  exit 1
}

activate_release() {
  ln -sfn "$1" "$BASE_DIR/.current-next" && mv -Tf "$BASE_DIR/.current-next" "$CURRENT_LINK"
}

check_local() {
  local url="http://127.0.0.1:$PORT"
  local path health_body
  for _ in {1..20}; do
    if health_body="$(curl -fsS --max-time 3 "$url/api/health" 2>/dev/null)"; then
      if grep -q '"status"[[:space:]]*:[[:space:]]*"ok"' <<< "$health_body"; then
        for path in /api/orgs / /cadastro /painel /manifest.webmanifest /sw.js; do
          curl -fsS --max-time 5 "$url$path" >/dev/null || return 1
        done
        return 0
      fi
    fi
    sleep 1
  done
  return 1
}

if [[ "$MODE" == "rollback" ]]; then
  if [[ ! -L "$CURRENT_LINK" ]]; then
    echo "ERRO: nenhuma release ativa encontrada em $CURRENT_LINK." >&2
    exit 1
  fi
  CURRENT_REAL="$(readlink -e "$CURRENT_LINK")"
  # shellcheck disable=SC2012
  mapfile -t CANDIDATES < <(ls -1dt "$RELEASES_DIR"/* 2>/dev/null || true)
  TARGET=""
  for dir in "${CANDIDATES[@]}"; do
    if [[ -d "$dir" && "$dir" != "$CURRENT_REAL" ]]; then
      TARGET="$dir"
      break
    fi
  done
  if [[ -z "$TARGET" ]]; then
    echo "ERRO: nenhuma release anterior disponivel em $RELEASES_DIR para rollback." >&2
    exit 1
  fi
  echo "==> Executando rollback de $ENV_NAME para $TARGET"
  activate_release "$TARGET"
  if ! systemctl restart "$SERVICE" || ! check_local; then
    echo "ERRO: falha ao ativar rollback ($TARGET). Restaurando $CURRENT_REAL." >&2
    activate_release "$CURRENT_REAL"
    systemctl restart "$SERVICE" || true
    exit 1
  fi
  echo "==> Rollback de $ENV_NAME concluido e saudavel em $TARGET"
  exit 0
fi

if [[ ! "$SHA" =~ ^[0-9a-f]{40}$ ]]; then
  echo "SHA invalido: $SHA (esperado hash hex de 40 caracteres)" >&2
  exit 2
fi

if [[ ! -f "$ENV_FILE" ]]; then
  echo "Arquivo de ambiente ausente: $ENV_FILE" >&2
  exit 1
fi

EXPECTED_TARBALL_NAME="cadastro-$ENV_NAME-$SHA.tar.gz"
TARBALL_PATH="$(readlink -e "$TARBALL_INPUT" || true)"
if [[ -z "$TARBALL_PATH" || ! -f "$TARBALL_PATH" ]]; then
  echo "ERRO: pacote de release nao encontrado: $TARBALL_INPUT" >&2
  exit 1
fi
case "$TARBALL_PATH" in
  /tmp/"$EXPECTED_TARBALL_NAME"|/var/tmp/"$EXPECTED_TARBALL_NAME") ;;
  *)
    echo "ERRO: pacote de release fora do caminho permitido (/tmp ou /var/tmp/$EXPECTED_TARBALL_NAME): $TARBALL_PATH" >&2
    exit 1
    ;;
esac

CHECKSUM_PATH="${TARBALL_PATH}.sha256"
if [[ ! -s "$CHECKSUM_PATH" ]]; then
  echo "ERRO: arquivo de checksum ausente: $CHECKSUM_PATH" >&2
  exit 1
fi

EXPECTED_HASH="$(awk '{print $1; exit}' "$CHECKSUM_PATH")"
if [[ ! "$EXPECTED_HASH" =~ ^[0-9a-f]{64}$ ]]; then
  echo "ERRO: formato de SHA-256 invalido em $CHECKSUM_PATH" >&2
  exit 1
fi
ACTUAL_HASH="$(sha256sum "$TARBALL_PATH" | awk '{print $1}')"
if [[ "$ACTUAL_HASH" != "$EXPECTED_HASH" ]]; then
  echo "ERRO: divergencia de SHA-256 para $TARBALL_PATH (esperado $EXPECTED_HASH, obtido $ACTUAL_HASH)" >&2
  exit 1
fi

if ! command -v uv >/dev/null 2>&1; then
  echo "ERRO: binario 'uv' nao encontrado na VPS." >&2
  exit 1
fi

mkdir -p "$RELEASES_DIR" "$BACKUP_DIR" "$UV_CACHE_DIR"
if [[ ! -d "${DB_FILE%/*}" ]]; then
  install -d -o cadastro-api -g cadastro-api -m 0750 "${DB_FILE%/*}"
fi

RELEASE_DIR="$(mktemp -d "$RELEASES_DIR/$SHA.XXXXXX")"
cleanup() {
  if [[ -L "$CURRENT_LINK" ]]; then
    if [[ "$(readlink -f "$CURRENT_LINK")" != "$RELEASE_DIR" ]]; then
      rm -rf -- "$RELEASE_DIR"
    fi
  else
    rm -rf -- "$RELEASE_DIR"
  fi
  rm -f -- "$TARBALL_PATH" "$CHECKSUM_PATH"
}
trap cleanup EXIT

echo "==> Validando e extraindo pacote $EXPECTED_TARBALL_NAME"
if tar -tzf "$TARBALL_PATH" | grep -qE '(^/|(^|/)\.\.(/|$))'; then
  echo "ERRO: pacote contem caminho inseguro (absoluto ou path traversal)." >&2
  exit 1
fi
tar --no-same-owner --no-same-permissions -xzf "$TARBALL_PATH" -C "$RELEASE_DIR"

for required_file in \
  "$RELEASE_DIR/RELEASE_META" \
  "$RELEASE_DIR/web/dist/index.html" \
  "$RELEASE_DIR/api/app/main.py" \
  "$RELEASE_DIR/api/pyproject.toml" \
  "$RELEASE_DIR/api/uv.lock" \
  "$RELEASE_DIR/db/schema.sql"; do
  if [[ ! -f "$required_file" ]]; then
    echo "ERRO: artefato incompleto — arquivo ausente: $required_file" >&2
    exit 1
  fi
done

meta_value() {
  grep -E "^$1=" "$RELEASE_DIR/RELEASE_META" | tail -n 1 | cut -d= -f2- | tr -d '[:space:]' || true
}

META_SHA="$(meta_value SHA)"
META_ENV="$(meta_value ENV)"
META_GOOGLE_CLIENT_ID="$(meta_value GOOGLE_CLIENT_ID)"

if [[ "$META_SHA" != "$SHA" ]]; then
  echo "ERRO: SHA em RELEASE_META ($META_SHA) diverge do parametro ($SHA)." >&2
  exit 1
fi
if [[ "$META_ENV" != "$ENV_NAME" ]]; then
  echo "ERRO: ENV em RELEASE_META ($META_ENV) diverge do ambiente ($ENV_NAME)." >&2
  exit 1
fi

ENV_GOOGLE_CLIENT_ID="$(grep -E '^CADASTRO_GOOGLE_CLIENT_ID=' "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d '[:space:]' || true)"
if [[ -n "$ENV_GOOGLE_CLIENT_ID" && -n "$META_GOOGLE_CLIENT_ID" && "$ENV_GOOGLE_CLIENT_ID" != "$META_GOOGLE_CLIENT_ID" ]]; then
  echo "ERRO: VITE_GOOGLE_CLIENT_ID do artefato diverge de CADASTRO_GOOGLE_CLIENT_ID em $ENV_FILE." >&2
  exit 1
fi

echo "==> Instalando dependencias da API (uv sync --frozen --no-dev)"
(
  cd "$RELEASE_DIR/api"
  UV_CACHE_DIR="$UV_CACHE_DIR" uv sync --frozen --no-dev
)

chown -R root:cadastro-api "$RELEASE_DIR"
chmod -R a+rX,go-w "$RELEASE_DIR"

PREVIOUS_TARGET=""
if [[ -L "$CURRENT_LINK" ]]; then
  PREVIOUS_TARGET="$(readlink -e "$CURRENT_LINK" || true)"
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
  mapfile -t old_backups < <(ls -1t "$BACKUP_DIR/$ENV_NAME"-*.sqlite.gz.age 2>/dev/null | tail -n +15 || true)
  for backup in "${old_backups[@]}"; do
    rm -f -- "$backup"
  done
)

if [[ -f "$DB_FILE" ]]; then
  echo "==> Executando backup pre-deploy do SQLite"
  backup_before_deploy
fi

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

echo "==> Deploy Web + API $ENV_NAME ($SHA) ativo e saudavel na porta $PORT"

# Mantem as 5 releases mais recentes (preservando a atual)
CURRENT_REAL="$(readlink -f "$CURRENT_LINK")"
# shellcheck disable=SC2012
mapfile -t OLD_RELEASES < <(ls -1dt "$RELEASES_DIR"/* 2>/dev/null | tail -n +6 || true)
for dir in "${OLD_RELEASES[@]}"; do
  if [[ "$dir" != "$CURRENT_REAL" ]]; then
    rm -rf -- "$dir"
  fi
done
