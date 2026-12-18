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
VPS (Cloudflare Tunnel / Caddy TLS → smas.enzostana.space)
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
deploy/  cadastro-deploy.sh, cadastro-backup.sh, cadastro-restore-test.sh, systemd services/timers, Caddyfile
.github/ CI (lint/typecheck/build/testes/Gitleaks) e deploy automatizado 100% VPS via SSH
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

## Deploy

Em pushes para `main` ou `staging`, o CI executa os checks de Web, API e Gitleaks antes de publicar em staging. O smoke test verifica a saúde da API, as rotas do app e os arquivos da PWA após a publicação. [Workflow de CI](.github/workflows/ci.yml) · [Workflow de staging](.github/workflows/deploy-staging.yml)

Para restringir staging pelo Cloudflare Access, proteja `smas.enzostana.space` e `api-cadastro-pcps.enzostana.space` em todos os caminhos. Permita apenas `gdados.smas@prefeitura.rio` e `enzosa1601@gmail.com` na política de acesso humano. Configure a validação do JWT do Access no túnel e mantenha o login e os perfis Google da aplicação. [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) · [Validação no túnel](https://developers.cloudflare.com/tunnel/reference/origin-parameters/#access)

Antes de ativar a política, cadastre um token de serviço na política **Service Auth** da aplicação e grave `CF_ACCESS_CLIENT_ID` e `CF_ACCESS_CLIENT_SECRET` nos segredos do ambiente `staging` do GitHub. Defina `STAGING_ACCESS_REQUIRED=1` nesse ambiente e valide o smoke com o token. [Tokens de serviço do Cloudflare](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/)

Os backups locais e de pré-deploy exigem destinatários age. Instale o binário e configure a chave pública em `/etc/cadastro/backup-age.pub` ou em `CADASTRO_BACKUP_AGE_PUBKEY_FILE` no arquivo de backup do ambiente. Guarde a chave privada no cofre da equipe. A política da `main` deve exigir PR revisado e os checks `web`, `api` e `secrets`.

Produção roda em uma VPS separada. O deploy é disparado manualmente na `main` e exige que o mesmo commit tenha passado no CI e no smoke test de staging. O backup incremental é executado diariamente às 02h no horário de Brasília. [Workflow de produção](.github/workflows/deploy-production.yml) · [Instalação e validação de produção](deploy/production.md)

## Referências

- [Frontend e autenticação](web/README.md)
- [Esquema do banco](db/schema.sql)
- [Script de deploy na VPS](deploy/cadastro-deploy.sh)
- [Política de segurança](SECURITY.md)
- [Manual de Marca da Prefeitura do Rio 2025](https://drive.google.com/file/d/15_1_jHQv5gTHH8WuR8nsgEYhaVD5h6R3/view)
