# Cadastro Prontuário Social

Plataforma multi-órgão para solicitações de acesso ao **Prontuário Carioca de Proteção Social**.

Substitui o formulário único da SMAS por um fluxo em que cada órgão tem seu gestor, suas unidades
e seus tipos de profissional. A base oficial é o SQLite; cada órgão tem uma planilha Google
espelho, editável pelo gestor, e o gestor envia o e-mail de boas-vindas manualmente.

> Status: **F1 — fundação**. Frontend (React/Vite/TanStack Router, estrutura Bulletproof), API
> (FastAPI/SQLite) e testes verdes. Firebase, OAuth de Sheets, template da SMAS e validação em
> staging são as próximas etapas (F0/F1).

## Arquitetura

```
@prefeitura.rio (solicitante / gestor / GDS)
   │ Firebase Auth Google (projeto sob leone.smtr@gmail.com, hd=prefeitura.rio)
   ▼
Firebase Hosting — web/ (React + Vite + TanStack Router)
   │ Bearer ID token
   ▼
FastAPI + SQLite (VPS, Caddy/TLS)
   ├── catálogo (órgãos, unidades, tipos)
   ├── solicitações + eventos/auditoria
   └── fila sheet_sync → Apps Script/Sheets (F4)
```

- **Sem e-mail automático no app nesta fase.** A SMAS continua no Apps Script atual; o gestor de
  cada outro órgão processa a planilha e envia o e-mail manualmente.
- **Sem Firestore/Functions.** Firebase Spark (Hosting + Auth), VPS existente, Sheets e GitHub
  público — sem custo novo.
- **DB é a prova real:** guarda o original do formulário e cada alteração (autor, data, origem,
  antes/depois). A planilha é a cópia de trabalho do gestor.

## Estrutura

```
web/     React + Vite + TypeScript + TanStack Router + TanStack Query + Tailwind
api/     FastAPI + SQLite + autenticação Firebase + RBAC por órgão
db/      schema.sql (SQLite)
docs/    arquitetura, mapeamento SMAS, modelo de dados, governança, operação
deploy/  Caddy/systemd, deploy do Hosting, exemplos de ambiente
.github/ CI e templates de deploy (staging/produção)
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
cp .env.example .env.local         # preencher com a config pública do Firebase
npm run dev                        # http://localhost:5173
```

Sem Firebase configurado, a tela de login fica desabilitada (a API local pode rodar com
`CADASTRO_NOAUTH=1` para testes).

## Checks

```bash
cd web && npm run lint && npm run build && npm run typecheck && npm test
cd api && uv run ruff check app tests && uv run pytest
```

## Docs

- [Arquitetura](docs/arquitetura.md)
- [Mapeamento SMAS](docs/mapeamento-smas.md) — **aprovar antes do template**
- [Modelo de dados](docs/modelo-dados.md)
- [Governança de dados](docs/governanca-dados.md)
- [Operação](docs/operacao.md)

## Fases

F0 mapeamento/template/Firebase/OAuth · F1 fundação · F2 domínio · F3 formulário e admin ·
F4 Sheets · F5 hardening · F6 produção · F7 migração SMAS/automação de e-mail.
