#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 || $# -gt 2 ]]; then
  echo "Uso: cadastro-restore-test <arquivo.sqlite[.gz][.age]> [chave-privada-age]" >&2
  exit 2
fi

BACKUP_FILE="$1"
AGE_KEY_FILE="${2:-}"

if [[ ! -f "$BACKUP_FILE" ]]; then
  echo "Arquivo nao encontrado: $BACKUP_FILE" >&2
  exit 1
fi

TMP_DIR="$(mktemp -d "/tmp/cadastro-restore-test.XXXXXX")"
chmod 700 "$TMP_DIR"
cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

CURRENT="$BACKUP_FILE"

if [[ "$CURRENT" == *.age ]]; then
  if [[ -z "$AGE_KEY_FILE" || ! -f "$AGE_KEY_FILE" ]]; then
    echo "ERRO: informe o caminho da chave privada age como 2o argumento." >&2
    exit 2
  fi
  if ! command -v age >/dev/null 2>&1; then
    echo "ERRO: binario 'age' nao encontrado." >&2
    exit 1
  fi
  if [[ "$CURRENT" == *.gz.age ]]; then
    DECRYPTED="$TMP_DIR/decrypted.sqlite.gz"
  else
    DECRYPTED="$TMP_DIR/decrypted.sqlite"
  fi
  age -d -i "$AGE_KEY_FILE" -o "$DECRYPTED" "$CURRENT"
  CURRENT="$DECRYPTED"
fi

if [[ "$CURRENT" == *.gz ]]; then
  RESTORED="$TMP_DIR/restored.sqlite"
  gzip -d -c "$CURRENT" > "$RESTORED"
  CURRENT="$RESTORED"
fi

python3 - "$CURRENT" <<'PY'
import sqlite3, sys

db_path = sys.argv[1]
conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
conn.row_factory = sqlite3.Row
try:
    integrity = conn.execute("PRAGMA integrity_check").fetchall()
    if [tuple(r) for r in integrity] != [("ok",)]:
        raise SystemExit(f"FALHA integrity_check: {integrity}")
    fk_errors = conn.execute("PRAGMA foreign_key_check").fetchall()
    if fk_errors:
        raise SystemExit(f"FALHA foreign_key_check: {len(fk_errors)} violacoes")

    migrations = []
    has_migrations = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migrations'"
    ).fetchone()
    if has_migrations:
        migrations = [r["version"] for r in conn.execute("SELECT version FROM schema_migrations ORDER BY version")]

    counts = {}
    for table in ("orgs", "users", "units", "requests", "request_events"):
        counts[table] = conn.execute(f"SELECT COUNT(*) AS c FROM {table}").fetchone()["c"]

    print("Restore validado com sucesso:")
    print(f"  integrity_check:   ok")
    print(f"  foreign_key_check: ok")
    print(f"  schema_version:    {migrations[-1] if migrations else 'legado'}")
    for table, count in counts.items():
        print(f"  {table}: {count}")
finally:
    conn.close()
PY
