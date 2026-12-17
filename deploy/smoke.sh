#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-${BASE_URL:-}}"
if [[ -z "$BASE_URL" ]]; then
  echo "Uso: smoke.sh <base-url>" >&2
  exit 2
fi

BASE_URL="${BASE_URL%/}"
access_headers=()
if [[ -n "${CF_ACCESS_CLIENT_ID:-}" && -n "${CF_ACCESS_CLIENT_SECRET:-}" ]]; then
  access_headers=(
    -H "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID"
    -H "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET"
  )
fi

get() {
  curl -fsS --max-time 20 "${access_headers[@]}" "$@"
}

get "$BASE_URL/api/health" | jq -e '.status == "ok"'
get "$BASE_URL/api/orgs" | jq -e 'type == "array"'

for path in / /painel /cadastro /solicitar /minhas-solicitacoes /admin /gestor; do
  code=$(get -o /dev/null -w "%{http_code}" "$BASE_URL$path")
  echo "$path -> $code"
  test "$code" = "200"
done

manifest=$(get "$BASE_URL/manifest.webmanifest")
jq -e '(.name | type == "string") and (.short_name == "Cadastro PCSS") and (.icons | type == "array")' <<< "$manifest"

worker_type=$(get -o /dev/null -w "%{content_type}" "$BASE_URL/sw.js")
case "$worker_type" in
  application/javascript*|text/javascript*) ;;
  *) echo "::error::Content-Type inesperado para /sw.js: $worker_type"; exit 1 ;;
esac
