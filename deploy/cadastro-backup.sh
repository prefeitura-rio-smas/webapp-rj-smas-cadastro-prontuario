#!/usr/bin/env bash
set -euo pipefail

export PATH="/usr/local/bin:/usr/bin:/bin"

if [[ $# -ne 1 ]]; then
  echo "Uso: cadastro-backup <staging|prod>" >&2
  exit 2
fi

ENV_NAME="$1"
case "$ENV_NAME" in
  staging|prod) ;;
  *)
    echo "Ambiente invalido: $ENV_NAME (use staging ou prod)" >&2
    exit 2
    ;;
esac

DEFAULT_ENV_FILE=/etc/cadastro/backup.env
if [[ "$ENV_NAME" == prod ]]; then
  DEFAULT_ENV_FILE=/etc/cadastro/backup-prod.env
fi
BACKUP_ENV_FILE="${CADASTRO_BACKUP_ENV:-$DEFAULT_ENV_FILE}"
if [[ -f "$BACKUP_ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$BACKUP_ENV_FILE"
fi

DB_FILE="${CADASTRO_DB_FILE:-/var/lib/cadastro/$ENV_NAME/cadastro.sqlite}"
BACKUP_ROOT="${CADASTRO_BACKUP_DIR:-/var/backups/cadastro/$ENV_NAME}"
AGE_PUBKEY_FILE="${CADASTRO_BACKUP_AGE_PUBKEY_FILE:-/etc/cadastro/backup-age.pub}"
RCLONE_REMOTE="${CADASTRO_BACKUP_RCLONE_REMOTE:-}"
export RCLONE_CONFIG="${CADASTRO_BACKUP_RCLONE_CONFIG:-/etc/cadastro/rclone.conf}"
RESTIC_REPOSITORY="${CADASTRO_BACKUP_RESTIC_REPOSITORY:-}"
RESTIC_PASSWORD_FILE="${CADASTRO_BACKUP_RESTIC_PASSWORD_FILE:-}"
LOCAL_KEEP="${CADASTRO_BACKUP_LOCAL_KEEP:-28}"

if [[ ! "$LOCAL_KEEP" =~ ^[1-9][0-9]*$ ]]; then
  echo "ERRO: CADASTRO_BACKUP_LOCAL_KEEP deve ser um inteiro positivo." >&2
  exit 2
fi
if [[ ! -s "$AGE_PUBKEY_FILE" ]] || ! command -v age >/dev/null 2>&1; then
  echo "ERRO: backup local exige o binario age e os destinatarios em $AGE_PUBKEY_FILE." >&2
  exit 1
fi

umask 077
mkdir -p "$BACKUP_ROOT"
chmod 700 "$BACKUP_ROOT"
exec 9>"$BACKUP_ROOT/.backup.lock"
flock -n 9 || {
  echo "Outro backup de $ENV_NAME ja esta em andamento." >&2
  exit 1
}

if [[ ! -f "$DB_FILE" ]]; then
  echo "Banco SQLite nao encontrado: $DB_FILE" >&2
  exit 1
fi

TMP_DIR="$(mktemp -d "/tmp/cadastro-backup-$ENV_NAME.XXXXXX")"
LOCAL_TEMP=""
cleanup() {
  if [[ -n "$LOCAL_TEMP" ]]; then
    rm -f -- "$LOCAL_TEMP"
  fi
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RAW_SNAPSHOT="$TMP_DIR/cadastro-$ENV_NAME-$STAMP.sqlite"

echo "==> Gerando snapshot consistente de $DB_FILE"
python3 - "$DB_FILE" "$RAW_SNAPSHOT" <<'PY'
import sqlite3, sys
from pathlib import Path

src_path, dst_path = sys.argv[1], sys.argv[2]
src = sqlite3.connect(Path(src_path).resolve().as_uri() + "?mode=ro", uri=True, timeout=30)
dst = sqlite3.connect(dst_path)
try:
    src.backup(dst)
finally:
    dst.close()
    src.close()

check = sqlite3.connect(dst_path)
try:
    integrity = check.execute("PRAGMA integrity_check").fetchall()
    if integrity != [("ok",)]:
        raise SystemExit(f"Falha no PRAGMA integrity_check: {integrity}")
    fk_errors = check.execute("PRAGMA foreign_key_check").fetchall()
    if fk_errors:
        raise SystemExit(f"Falha no PRAGMA foreign_key_check: {len(fk_errors)} violacoes")
    total_requests = check.execute("SELECT COUNT(*) FROM requests").fetchone()[0]
    print(f"Snapshot validado (integrity=ok, foreign_keys=ok, requests={total_requests})")
finally:
    check.close()
PY

FINAL_NAME="cadastro-$ENV_NAME-$STAMP.sqlite.gz.age"
LOCAL_TEMP="$(mktemp "$BACKUP_ROOT/.cadastro-$ENV_NAME.XXXXXX")"
gzip -9 -c "$RAW_SNAPSHOT" | age -R "$AGE_PUBKEY_FILE" > "$LOCAL_TEMP"
mv -T -- "$LOCAL_TEMP" "$BACKUP_ROOT/$FINAL_NAME"
LOCAL_TEMP=""
echo "==> Backup local gravado em $BACKUP_ROOT/$FINAL_NAME"

# Retencao local
# Os nomes dos arquivos sao gerados pelo script.
# shellcheck disable=SC2012
mapfile -t OLD_LOCAL < <(ls -1t "$BACKUP_ROOT"/cadastro-"$ENV_NAME"-*.sqlite.gz* 2>/dev/null | tail -n +"$((LOCAL_KEEP + 1))" || true)
for old_file in "${OLD_LOCAL[@]}"; do
  rm -f "$old_file"
done

# O Restic recebe o SQLite bruto para deduplicar antes de comprimir e criptografar.
if [[ "$ENV_NAME" == prod || -n "$RESTIC_REPOSITORY" ]]; then
  if ! command -v restic >/dev/null 2>&1 || ! command -v rclone >/dev/null 2>&1; then
    echo "ERRO: backup offsite exige os binarios 'restic' e 'rclone' instalados." >&2
    exit 1
  fi
  if [[ "$RESTIC_REPOSITORY" != rclone:?*:?* || ! -s "$RESTIC_PASSWORD_FILE" || ! -r "$RCLONE_CONFIG" ]]; then
    echo "ERRO: configure o repositorio Restic via rclone, o arquivo de senha e o rclone.conf em $BACKUP_ENV_FILE." >&2
    exit 1
  fi
  if [[ -n "${CACHE_DIRECTORY:-}" ]]; then
    export RESTIC_CACHE_DIR="$CACHE_DIRECTORY"
  fi
  echo "==> Enviando snapshot SQLite ao Restic (append-only)"
  restic -r "$RESTIC_REPOSITORY" --password-file "$RESTIC_PASSWORD_FILE" \
    -o rclone.args="serve restic --stdio --append-only" \
    backup --stdin --stdin-filename cadastro.sqlite --tag "cadastro-$ENV_NAME" < "$RAW_SNAPSHOT"
  echo "==> Envio Restic concluido"
elif [[ -n "$RCLONE_REMOTE" ]]; then
  if ! command -v rclone >/dev/null 2>&1; then
    echo "ERRO: CADASTRO_BACKUP_RCLONE_REMOTE definido, mas 'rclone' nao esta instalado." >&2
    exit 1
  fi
  REMOTE_DEST="${RCLONE_REMOTE%/}/$ENV_NAME"
  echo "==> Enviando backup criptografado para $REMOTE_DEST"
  rclone copy --config "$RCLONE_CONFIG" "$BACKUP_ROOT/$FINAL_NAME" "$REMOTE_DEST/"
  echo "==> Envio offsite concluido"
fi
