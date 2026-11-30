# Operação

## Local

```bash
cd api && uv sync && cp .env.example .env
uv run python -m app.seed
uv run uvicorn app.main:app --reload --port 8000

cd web && npm install && cp .env.example .env.local
npm run dev
```

`CADASTRO_NOAUTH=1` libera a API sem Firebase (somente local/testes). O front continua exigindo
Firebase para o login; sem `VITE_FIREBASE_*` a tela de login fica desabilitada.

## Firebase (F0/F1)

Conta: `leone.smtr@gmail.com` (única com acesso ao Firebase).

1. Criar o projeto GCP/Firebase `cadastro-prontuario-smas` (Spark) e habilitar Firebase
   (`projects:addFirebase`).
2. Criar os sites `cadastro-prontuariosocial` e `cadastro-prontuariosocial-staging`.
3. Criar o Web App e copiar a config pública para `web/.env.local` (e para as vars do CI).
4. Habilitar Auth com provider Google; autorizar `localhost`, os dois `.web.app` e os domínios
   `firebaseapp.com` do projeto.
5. O backend verifica o ID token com o project ID (`CADASTRO_FIREBASE_PROJECT`); não usa keyfile.

O deploy do Hosting pode ser local (`deploy/deploy_hosting.py`, com o token do gcloud) ou via CI
(`npx firebase-tools deploy --only hosting:<target>`).

O script local **aplica o `config` do `firebase.json`** (rewrite SPA `** -> /index.html` e headers)
na versão do Hosting. Sem isso, `/` abre mas `/admin`, `/gestor` e `/solicitar` retornam 404 no
acesso direto/refresh. Fallback manual:

```bash
cd web && VITE_API_URL=https://cadastro-prontuario-staging.152.53.195.232.nip.io npm run build
npx --yes firebase-tools@13 deploy --only hosting:cadastro-prontuariosocial-staging \
  --project cadastro-prontuario-smas --non-interactive
```

Smoke obrigatório após deploy: `/`, `/admin`, `/gestor`, `/solicitar`, `/minhas-solicitacoes` = 200.

## Sheets (F0/F4)

- Token OAuth do `leone.abreu@prefeitura.rio` com escopos Drive + Sheets, guardado em arquivo 600
  fora do repositório (ex.: `/etc/cadastro/google.env`).
- O app cria a cópia do template por órgão; **o compartilhamento com os gestores é manual**.
- A fila `sheet_sync` é consumida na F4 (worker ainda não implementado; nesta fase as linhas ficam
  `pending`).

## API na VPS (F6)

```
/opt/cadastro/{prod,staging}/current   release
/var/lib/cadastro/{prod,staging}/cadastro.sqlite
/etc/cadastro/cadastro-{prod,staging}.env   (600)
systemd cadastro-api / cadastro-api-staging; portas 3107/3108
Caddy: cadastro-prontuario.152.53.195.232.nip.io / -staging
```

Smoke:

```bash
curl -fsS https://cadastro-prontuario.152.53.195.232.nip.io/health
curl -fsS -o /dev/null https://cadastro-prontuariosocial.web.app
systemctl is-active cadastro-api
```

## Backup/restore (F6)

```bash
sqlite3 /var/lib/cadastro/prod/cadastro.sqlite ".backup '/var/backups/cadastro-$(date +%F).sqlite'"
# teste de restore em arquivo novo, validação de contagens e integridade
sqlite3 /tmp/restore.sqlite "PRAGMA integrity_check; SELECT count(*) FROM requests;"
```

## Incidente

1. `/health` e `systemctl status cadastro-api`.
2. `journalctl -u cadastro-api -n 200 --no-pager` (sem PII em log).
3. Se for DB: parar a API, restaurar o backup validado, subir.
4. Se for frontend: rollback pelo release anterior no Firebase Hosting.
5. Registrar em `docs/incidentes.md` (a criar na F5).
