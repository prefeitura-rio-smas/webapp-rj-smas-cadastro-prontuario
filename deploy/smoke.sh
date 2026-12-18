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

# Aguarda propagacao da borda Cloudflare / restart da API
health_json=""
for attempt in 1 2 3 4 5 6; do
  if health_json="$(get "$BASE_URL/api/health" 2>/dev/null)"; then
    if jq -e '.status == "ok" and (.schema_version | type == "string") and (.schema_version | length > 0)' <<< "$health_json" >/dev/null 2>&1; then
      break
    fi
  fi
  if [[ "$attempt" -eq 6 ]]; then
    echo "::error::/api/health nao respondeu com status ok apos 6 tentativas" >&2
    exit 1
  fi
  echo "Tentativa $attempt/6 falhou para /api/health; aguardando 5s..." >&2
  sleep 5
done
echo "Health OK: $health_json"

get "$BASE_URL/api/orgs" | jq -e 'type == "array"' >/dev/null

not_found_code="$(curl -sS --max-time 20 "${access_headers[@]}" -o /dev/null -w "%{http_code}" "$BASE_URL/api/__smoke_not_found__")"
echo "/api/__smoke_not_found__ -> $not_found_code"
test "$not_found_code" = "404"

for path in / /painel /cadastro /minhas-solicitacoes /admin; do
  code="$(get -o /dev/null -w "%{http_code}" "$BASE_URL$path")"
  echo "$path -> $code"
  test "$code" = "200"
done

manifest="$(get "$BASE_URL/manifest.webmanifest")"
jq -e '(.name | type == "string") and (.short_name == "Cadastro PCSS") and (.icons | type == "array")' <<< "$manifest" >/dev/null

worker_type="$(get -o /dev/null -w "%{content_type}" "$BASE_URL/sw.js")"
case "$worker_type" in
  application/javascript*|text/javascript*) ;;
  *) echo "::error::Content-Type inesperado para /sw.js: $worker_type" >&2; exit 1 ;;
esac

offline_code="$(get -o /dev/null -w "%{http_code}" "$BASE_URL/offline.html")"
echo "/offline.html -> $offline_code"
test "$offline_code" = "200"

echo "Smoke test aprovado em $BASE_URL"
