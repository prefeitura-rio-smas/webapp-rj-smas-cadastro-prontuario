# Cadastro Prontuário Social

Plataforma multi-órgão para solicitações e gestão de acesso ao **Prontuário Carioca de Proteção Social**.

Substitui o formulário único da SMAS por um fluxo em que cada órgão tem seus administradores,
gestores, unidades, tipos de profissional e formulário configurável. O frontend/PWA roda no
**Firebase Hosting** e conversa via REST/HTTPS com a **API FastAPI + SQLite WAL** na VPS, com
notificações de conclusão em HTML enviadas pela ponte Google Apps Script (ou SMTP) e backups
automáticos criptografados.

## Arquitetura (Front no Firebase Hosting + API/SQLite na VPS)

```
@prefeitura.rio (solicitante / gestor / admin de órgão / master)
   │ HTTPS
   ▼
Firebase Hosting — dois sites independentes, mesmo código (web/):
   ├── Cadastro   cadastro-prontuariosocial[-staging].web.app        (build --mode cadastro)
   └── Painel     cadastro-prontuariosocial-admin[-staging].web.app  (build --mode admin)
         │ fetch(VITE_API_URL) · Authorization: Bearer + CORS restrito
         ▼
VPS (Cloudflare Tunnel / Caddy TLS → api-cadastro-pcps.enzostana.space)
   └── FastAPI + SQLite WAL (systemd)
       ├── /health, /auth/*, /orgs, /requests, /requests/export, /admin/*
       ├── Migrações versionadas (db/migrations/) + views read-only
       ├── Worker e-mail (request_completion_mail → Apps Script HTTPS ou SMTP)
       └── Backup agendado a cada 6h (sqlite3.backup + age + rclone)
```

- **Zero segredos ou tokens estáticos no frontend:** o bundle do Firebase contém apenas
  `VITE_API_URL` e o `VITE_GOOGLE_CLIENT_ID` público. A autenticação usa Google Identity Services
  com sessões opacas temporárias (hash SHA-256 no SQLite).
- **SQLite WAL é a fonte oficial:** guarda o original do formulário, cada alteração de status
  (autor, data, origem, antes/depois) e o estado de envio da notificação de conclusão, com
  exportação CSV/JSON via API respeitando RBAC por órgão.

## Estrutura

```
web/     React 19 + Vite + TypeScript + TanStack Router + TanStack Query + Tailwind + PWA (Firebase Hosting: site de cadastro e painel admin separados por modo de build)
api/     FastAPI + SQLite WAL + Google Identity Services + RBAC por órgão + exportação + e-mail (VPS)
db/      schema.sql, migrations/*.sql e catálogo inicial SMAS
docs/    arquitetura, mapeamento SMAS, modelo de dados, governança, operação, pontes Apps Script
deploy/  cadastro-deploy.sh, cadastro-backup.sh, cadastro-restore-test.sh, systemd services/timers, Caddyfile
.github/ CI (lint/typecheck/build/testes/Gitleaks) e deploy automatizado (API na VPS + Front no Firebase via WIF)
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
cp .env.example .env.local         # preencher VITE_API_URL e VITE_GOOGLE_CLIENT_ID
npm run dev                        # http://localhost:5173
```

Para testes locais rápidos sem Google OAuth, use `CADASTRO_EMAIL_LOGIN=1` (ou `CADASTRO_NOAUTH=1`
apenas em desenvolvimento).

## Checks

```bash
cd web && npm run lint && npm run typecheck && npm run build && npm run build:cadastro && npm run build:admin && npm test
cd api && uv run ruff check app tests && uv run pytest
```

## Docs

- [Arquitetura](docs/arquitetura.md)
- [Mapeamento SMAS](docs/mapeamento-smas.md)
- [Modelo de dados](docs/modelo-dados.md)
- [Governança de dados](docs/governanca-dados.md)
- [Operação e Deploy (Firebase + VPS)](docs/operacao.md)
- [Ponte Apps Script — E-mail de conclusão](docs/apps-script-email.md)
- [Ponte Apps Script — Entrada automática](docs/apps-script-ponte.md)
