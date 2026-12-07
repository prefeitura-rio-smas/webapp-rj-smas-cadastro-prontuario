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

BACKUP_ENV_FILE="${CADASTRO_BACKUP_ENV:-/etc/cadastro/backup.env}"
if [[ -f "$BACKUP_ENV_FILE" ]]; then
  # shellcheck disable=SC1090
  source "$BACKUP_ENV_FILE"
fi

DB_FILE="${CADASTRO_DB_FILE:-/var/lib/cadastro/$ENV_NAME/cadastro.sqlite}"
BACKUP_ROOT="${CADASTRO_BACKUP_DIR:-/var/backups/cadastro/$ENV_NAME}"
AGE_PUBKEY_FILE="${CADASTRO_BACKUP_AGE_PUBKEY_FILE:-/etc/cadastro/backup-age.pub}"
RCLONE_REMOTE="${CADASTRO_BACKUP_RCLONE_REMOTE:-}"
RCLONE_CONFIG="${CADASTRO_BACKUP_RCLONE_CONFIG:-/etc/cadastro/rclone.conf}"
LOCAL_KEEP="${CADASTRO_BACKUP_LOCAL_KEEP:-28}"
OFFSITE_MAX_AGE="${CADASTRO_BACKUP_OFFSITE_MAX_AGE:-90d}"
REQUIRE_ENCRYPTION="${CADASTRO_BACKUP_REQUIRE_ENCRYPTION:-1}"
LOCK_FILE="/run/cadastro-backup-$ENV_NAME.lock"

exec 9>"$LOCK_FILE"
flock -n 9 || {
  echo "Outro backup de $ENV_NAME ja esta em andamento." >&2
  exit 1
}

if [[ ! -f "$DB_FILE" ]]; then
  echo "Banco SQLite nao encontrado: $DB_FILE" >&2
  exit 1
fi

mkdir -p "$BACKUP_ROOT"
chmod 700 "$BACKUP_ROOT"

TMP_DIR="$(mktemp -d "/tmp/cadastro-backup-$ENV_NAME.XXXXXX")"
chmod 700 "$TMP_DIR"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
RAW_SNAPSHOT="$TMP_DIR/cadastro-$ENV_NAME-$STAMP.sqlite"
GZ_SNAPSHOT="$RAW_SNAPSHOT.gz"

echo "==> Gerando snapshot consistente de $DB_FILE"
python3 - "$DB_FILE" "$RAW_SNAPSHOT" <<'PY'
import sqlite3, sys

src_path, dst_path = sys.argv[1], sys.argv[2]
src = sqlite3.connect(f"file:{src_path}?mode=ro", uri=True, timeout=30)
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

gzip -9 -c "$RAW_SNAPSHOT" > "$GZ_SNAPSHOT"
chmod 600 "$GZ_SNAPSHOT"

FINAL_NAME=""
IS_ENCRYPTED=0

if [[ -f "$AGE_PUBKEY_FILE" ]]; then
  if ! command -v age >/dev/null 2>&1; then
    echo "ERRO: $AGE_PUBKEY_FILE existe, mas o binario 'age' nao esta instalado." >&2
    exit 1
  fi
  PUBKEY="$(grep -E '^age1[0-9a-z]+$' "$AGE_PUBKEY_FILE" | head -n 1 || true)"
  if [[ -z "$PUBKEY" ]]; then
    echo "ERRO: nenhuma chave publica 'age1...' valida encontrada em $AGE_PUBKEY_FILE" >&2
    exit 1
  fi
  FINAL_NAME="cadastro-$ENV_NAME-$STAMP.sqlite.gz.age"
  age -r "$PUBKEY" -o "$BACKUP_ROOT/$FINAL_NAME" "$GZ_SNAPSHOT"
  IS_ENCRYPTED=1
else
  if [[ -n "$RCLONE_REMOTE" && "$REQUIRE_ENCRYPTION" == "1" ]]; then
    echo "ERRO: envio offsite exige criptografia. Crie $AGE_PUBKEY_FILE ou defina CADASTRO_BACKUP_AGE_PUBKEY_FILE." >&2
    exit 1
  fi
  FINAL_NAME="cadastro-$ENV_NAME-$STAMP.sqlite.gz"
  cp "$GZ_SNAPSHOT" "$BACKUP_ROOT/$FINAL_NAME"
fi

chmod 600 "$BACKUP_ROOT/$FINAL_NAME"
echo "==> Backup local gravado em $BACKUP_ROOT/$FINAL_NAME"

# Retencao local
mapfile -t OLD_LOCAL < <(ls -1t "$BACKUP_ROOT"/cadastro-"$ENV_NAME"-*.sqlite.gz* 2>/dev/null | tail -n +"$((LOCAL_KEEP + 1))" || true)
for old_file in "${OLD_LOCAL[@]}"; do
  rm -f "$old_file"
done

# Envio offsite criptografado (ex.: Google Drive via rclone)
if [[ -n "$RCLONE_REMOTE" ]]; then
  if [[ "$IS_ENCRYPTED" -ne 1 && "$REQUIRE_ENCRYPTION" == "1" ]]; then
    echo "ERRO: bloqueado envio offsite sem criptografia." >&2
    exit 1
  fi
  if ! command -v rclone >/dev/null 2>&1; then
    echo "ERRO: CADASTRO_BACKUP_RCLONE_REMOTE definido, mas 'rclone' nao esta instalado." >&2
    exit 1
  fi
  REMOTE_DEST="${RCLONE_REMOTE%/}/$ENV_NAME"
  echo "==> Enviando backup criptografado para $REMOTE_DEST"
  rclone copy --config "$RCLONE_CONFIG" "$BACKUP_ROOT/$FINAL_NAME" "$REMOTE_DEST/"
  if [[ -n "$OFFSITE_MAX_AGE" ]]; then
    rclone delete --config "$RCLONE_CONFIG" --min-age "$OFFSITE_MAX_AGE" "$REMOTE_DEST/" || true
  fi
  echo "==> Envio offsite concluido"
fi
