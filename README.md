# Cadastro Prontuário Social

Plataforma multi-órgão para solicitações e gestão de acesso ao **Prontuário Carioca de Proteção Social**.

Substitui o formulário único da SMAS por um fluxo em que cada órgão tem seus administradores,
gestores, unidades, tipos de profissional e formulário configurável. Frontend/PWA e API rodam
juntos **100% na VPS** (FastAPI + SQLite WAL na mesma origem), com notificações de conclusão em HTML
enviadas pela ponte Google Apps Script (ou SMTP) e backups automáticos criptografados.

## Acesso em staging

- [Tela inicial](https://smas.enzostana.space/) com a identidade visual da Prefeitura do Rio e da Assistência Social, acesso ao painel e atalho para solicitar acesso.
- [Painel de gestão](https://smas.enzostana.space/painel) para administradores e gestores com conta Google institucional autorizada.
- [Formulário de solicitação](https://smas.enzostana.space/cadastro) para pedir cadastro ou alteração de conta no Prontuário Carioca.
- [Minhas solicitações](https://smas.enzostana.space/minhas-solicitacoes) para consultar o protocolo e acompanhar o andamento.

## Arquitetura (100% VPS — Web + API na mesma origem)

```
@prefeitura.rio (solicitante / gestor / admin de órgão / master)
   │ HTTPS
   ▼
VPS (Cloudflare Tunnel / Caddy TLS → smas.enzostana.space)
   └── FastAPI + SQLite WAL (systemd, CADASTRO_WEB_DIST → web/dist)
       ├── /cadastro, /minhas-solicitacoes   (formulário público e acompanhamento)
       ├── /painel, /, /admin/*, /gestor/*   (painel administrativo e gestão)
       ├── /api/*                            (/health, /auth/*, /orgs, /requests, /requests/export, /admin/*)
       ├── Migrações versionadas (db/migrations/) + views read-only
       ├── Worker e-mail (request_completion_mail → Apps Script HTTPS ou SMTP)
       └── Backup agendado a cada 6h (sqlite3.backup + age + rclone)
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
db/      schema.sql, migrations/*.sql e catálogo inicial SMAS
deploy/  cadastro-deploy.sh, cadastro-backup.sh, cadastro-restore-test.sh, systemd services/timers, Caddyfile
.github/ CI (lint/typecheck/build/testes/Gitleaks) e deploy automatizado 100% VPS via SSH
```

## Rodando localmente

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

## Deploy

O GitHub Actions publica em staging quando há um push em `main` ou `staging`. O workflow testa a saúde da API, as rotas do app e os arquivos da PWA após a publicação. [Workflow de staging](.github/workflows/deploy-staging.yml)

O fluxo de produção é acionado por tags `v*` ou execução manual do workflow dedicado. [Workflow de produção](.github/workflows/deploy-production.yml)

## Referências

- [Frontend e autenticação](web/README.md)
- [Esquema do banco](db/schema.sql)
- [Script de deploy na VPS](deploy/cadastro-deploy.sh)
- [Política de segurança](SECURITY.md)
- [Manual de Marca da Prefeitura do Rio 2025](https://drive.google.com/file/d/15_1_jHQv5gTHH8WuR8nsgEYhaVD5h6R3/view)
