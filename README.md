# Cadastro Prontuário Social

Plataforma multi-órgão para solicitações e gestão de acesso ao **Prontuário Carioca de Proteção Social**.

Substitui o formulário único da SMAS por um fluxo em que cada órgão tem seus administradores,
gestores, unidades, tipos de profissional e formulário configurável. A base oficial é o SQLite, com
notificações de conclusão em HTML enviadas pela ponte Google Apps Script (ou SMTP) e suporte a
instalação como **PWA** (`Cadastro PCSS`) em computadores e celulares.

## Arquitetura (100% VPS)

```
@prefeitura.rio (solicitante / gestor / admin de órgão / master)
   │ Google Identity Services (One Tap, @prefeitura.rio)
   ▼
VPS (systemd + Cloudflare Tunnel / Caddy TLS)
   └── FastAPI + SQLite (1 processo unificado)
       ├── /              Frontend React/Vite + PWA (CADASTRO_WEB_DIST)
       ├── /api/*         Catálogo, solicitações, formulários, auditoria e RBAC
       ├── worker e-mail  request_completion_mail → Ponte Google Apps Script (HTTPS) ou SMTP
       └── fila Sheets    sheet_sync (F4)
```

- **Sem Firebase.** Todo o sistema (frontend estático/PWA + API + SQLite) roda em um único serviço
  `systemd` na VPS, sem custo extra de hospedagem.
- **DB é a prova real:** guarda o original do formulário, cada alteração de status (autor, data,
  origem, antes/depois) e o estado de envio da notificação de conclusão.

## Estrutura

```
web/     React 19 + Vite + TypeScript + TanStack Router + TanStack Query + Tailwind + PWA
api/     FastAPI + SQLite + Google Identity Services + RBAC por órgão + envio de e-mail
db/      schema.sql (SQLite) e catálogo inicial SMAS
docs/    arquitetura, mapeamento SMAS, modelo de dados, governança, operação, pontes Apps Script
deploy/  cadastro-deploy.sh, systemd services, env examples, Caddyfile
.github/ CI (lint/typecheck/build/testes/Gitleaks) e deploy automatizado na VPS via SSH
```

## Rodando localmente

```bash
# API
cd api
uv sync
cp .env.example .env
uv run python -m app.seed          # órgão sintético para testar
uv run uvicorn app.main:app --reload --port 8000

# Web
cd web
npm install
cp .env.example .env.local         # preencher VITE_GOOGLE_CLIENT_ID se desejar login Google local
npm run dev                        # http://localhost:5173
```

Para testes locais rápidos sem Google OAuth, use `CADASTRO_EMAIL_LOGIN=1` (ou `CADASTRO_NOAUTH=1`
apenas em desenvolvimento).

## Checks

```bash
cd web && npm run lint && npm run typecheck && npm run build && npm test
cd api && uv run ruff check app tests && uv run pytest
```

## Docs

- [Arquitetura](docs/arquitetura.md)
- [Mapeamento SMAS](docs/mapeamento-smas.md)
- [Modelo de dados](docs/modelo-dados.md)
- [Governança de dados](docs/governanca-dados.md)
- [Operação e Deploy VPS](docs/operacao.md)
- [Ponte Apps Script — E-mail de conclusão](docs/apps-script-email.md)
- [Ponte Apps Script — Planilhas / Google Drive](docs/apps-script-sheets.md)
- [Ponte Apps Script — Entrada automática](docs/apps-script-ponte.md)
