# Cadastro Prontuário Social

Plataforma multi-órgão para solicitações e gestão de acesso ao **Prontuário Carioca de Proteção Social**.

Substitui o formulário único da SMAS por um fluxo em que cada órgão tem seus administradores,
unidades, tipos de profissional e formulário configurável. Frontend/PWA e API rodam
juntos **100% na VPS** (FastAPI + SQLite WAL na mesma origem), com notificações de conclusão em HTML
enviadas pela ponte Google Apps Script (ou SMTP) e backups automáticos criptografados.

## Acesso em staging

- [Tela inicial](https://smas.enzostana.space/) do painel de gestão, com a identidade visual da Prefeitura do Rio e da Assistência Social.
- [Painel de gestão](https://smas.enzostana.space/painel) para contas Google institucionais autorizadas.
- [Formulário de solicitação](https://smas.enzostana.space/cadastro) para pedir cadastro ou alteração de conta no Prontuário Carioca.
- [Minhas solicitações](https://smas.enzostana.space/minhas-solicitacoes) para consultar o protocolo e acompanhar o andamento.

## Arquitetura (100% VPS — Web + API na mesma origem)

```
@prefeitura.rio (solicitante / admin de órgão / master)
   │ HTTPS
   ▼
VPS (Cloudflare Tunnel → sem portas HTTP abertas)
   └── FastAPI + SQLite WAL (systemd, CADASTRO_WEB_DIST → web/dist)
       ├── /cadastro, /minhas-solicitacoes   (formulário público e acompanhamento)
       ├── /painel, /, /admin/*              (painel administrativo e gestão)
       ├── /api/*                            (/health, /auth/*, /orgs, /requests, /requests/export, /admin/*)
       ├── SQLite inicial e revisões em db/schema.sql + views read-only
       ├── Worker e-mail (request_completion_mail → Apps Script HTTPS ou SMTP)
       └── Backup SQLite (cópias locais e, em produção, Restic no Cloudflare R2)
```

- **Zero segredos ou tokens estáticos no frontend:** o bundle contém apenas `VITE_API_URL=/api` e o
  `VITE_GOOGLE_CLIENT_ID` público. A autenticação usa Google Identity Services com sessões opacas
  temporárias (hash SHA-256 no SQLite).
- **SQLite WAL é a fonte oficial:** guarda o original do formulário, cada alteração de status
  (autor, data, origem, antes/depois) e o estado de envio da notificação de conclusão, com
  exportação CSV/JSON via API respeitando RBAC por órgão.

## Estrutura

```
web/     React 19 + Vite + TypeScript + TanStack Router + TanStack Query + Tailwind + PWA (servido em / via FastAPI na VPS)
api/     FastAPI + SQLite WAL + Google Identity Services + RBAC por órgão + exportação + e-mail (montado em /api)
db/      schema.sql e catálogo inicial SMAS
deploy/  cadastro-deploy.sh, cadastro-backup.sh, cadastro-restore-test.sh, smoke.sh, systemd services/timers, Cloudflare Tunnel e R2 templates
.github/ CI (web, api, deploy-lint, Gitleaks) e CD por artefato imutável via SSH para VPS + Cloudflare
```

## Rodando localmente

Na inicialização, a API lê `db/schema.sql`, que contém o schema inicial e as
revisões numeradas. Em bancos existentes ou restaurados, ela valida o histórico
e aplica apenas as revisões pendentes. Para evoluir o banco, acrescente um bloco
`-- migration: NNNN_nome_da_revisao` ao final do arquivo. O checksum de cada
bloco depende do conteúdo entre marcadores, incluindo comentários e quebras de linha.

Abra um terminal para cada serviço, a partir da raiz do repositório.

```bash
# API
cd api
uv sync --frozen
cp .env.example .env
uv run python -m app.seed          # órgão sintético para testar
uv run uvicorn app.main:app --reload --port 8000
```

```bash
# Web
cd web
npm ci
cp .env.example .env.local
npm run dev                        # http://localhost:5173
```

O `.env.example` da API habilita `CADASTRO_EMAIL_LOGIN=1` para testar o formulário localmente por e-mail. Para testar o login do painel, configure o mesmo ID do cliente OAuth em `CADASTRO_GOOGLE_CLIENT_ID` na API e `VITE_GOOGLE_CLIENT_ID` no frontend.

## Checks

```bash
(cd web && npm run lint && npm run typecheck && npm run build && npm test)
(cd api && uv run ruff check app tests && uv run pytest)
```

## CI/CD e Deploy (VPS + Cloudflare)

O pipeline foi estruturado para hospedagem 100% na VPS atrás de **Cloudflare Tunnel** (sem Node.js nem Git na VPS):

- **CI ([ci.yml](.github/workflows/ci.yml)):** em PRs e pushes para `staging` ou `main`, valida `web` (lint, typecheck, testes, build), `api` (ruff, pytest, cobertura e inicialização limpa de `db/schema.sql`), `deploy-lint` (`bash -n` e `shellcheck`) e `secrets` (Gitleaks).
- **Staging ([deploy-staging.yml](.github/workflows/deploy-staging.yml)):** em pushes para `staging` (ou disparo manual), executa o workflow reutilizável [_deploy-vps.yml](.github/workflows/_deploy-vps.yml), gera o pacote imutável (`web/dist` + `api/` + `db/` + `RELEASE_META` + `.sha256`), envia via SCP e ativa na VPS com rollback automático e smoke test.
- **Produção ([deploy-production.yml](.github/workflows/deploy-production.yml)):** em merges na `main` (ou disparo manual), usa o mesmo workflow reutilizável com gate de aprovação no GitHub Environment `production`, backup pré-deploy criptografado, purge opcional de cache Cloudflare e smoke test público. [Instalação e validação de produção](deploy/production.md)

Para restringir staging pelo Cloudflare Access, proteja o domínio de staging (ex.: `smas.enzostana.space`) em todos os caminhos, configure a validação do JWT do Access no túnel ([cloudflare-tunnel.yml.example](deploy/cloudflare-tunnel.yml.example)) e cadastre um **Service Token** (`CF_ACCESS_CLIENT_ID` e `CF_ACCESS_CLIENT_SECRET`, com `CF_ACCESS_REQUIRED=1`) no ambiente `staging` do GitHub. [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) · [Tokens de serviço do Cloudflare](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/)

Os backups locais e de pré-deploy exigem destinatários `age` em `/etc/cadastro/backup-age.pub` (chave privada no cofre da equipe), e em produção o backup diário às 02h (horário de Brasília) envia snapshots deduplicados e criptografados ao **Cloudflare R2** via Restic. A política da `main` deve exigir PR revisado e os checks `web`, `api`, `deploy-lint` e `secrets`.

## Referências

- [Frontend e autenticação](web/README.md)
- [Esquema do banco](db/schema.sql)
- [Script de deploy na VPS](deploy/cadastro-deploy.sh)
- [Política de segurança](SECURITY.md)
- [Manual de Marca da Prefeitura do Rio 2025](https://drive.google.com/file/d/15_1_jHQv5gTHH8WuR8nsgEYhaVD5h6R3/view)
