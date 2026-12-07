# Operação

## Local

```bash
cd api && uv sync && cp .env.example .env
uv run python -m app.seed
uv run uvicorn app.main:app --reload --port 8000

cd web && npm install && cp .env.example .env.local
npm run dev
```

- `CADASTRO_NOAUTH=1` libera a API sem autenticação (somente local/testes; bloqueado em produção).
- `CADASTRO_EMAIL_LOGIN=1` habilita login por e-mail `@prefeitura.rio` para testes locais sem Google OAuth.
- Em staging e produção, use `CADASTRO_GOOGLE_CLIENT_ID` (Google Identity Services) com `CADASTRO_EMAIL_LOGIN=0`.

## Infraestrutura (Front no Firebase Hosting + API/SQLite na VPS)

O frontend (`web/dist`, incluindo PWA) é publicado no **Firebase Hosting** (`cadastro-prontuario-smas`),
enquanto a **API FastAPI + SQLite WAL** roda na VPS atrás de um subdomínio HTTPS dedicado (Cloudflare
Tunnel ou Caddy TLS).

- **Staging:**
  - Cadastro (Firebase Hosting): `https://cadastro-prontuariosocial-staging.web.app`
  - Painel admin (Firebase Hosting): `https://cadastro-prontuariosocial-admin-staging.web.app`
  - API (VPS): `https://api-cadastro-pcps.enzostana.space` → `127.0.0.1:3108`
- **Produção:**
  - Cadastro (Firebase Hosting): `https://cadastro-prontuariosocial.web.app`
  - Painel admin (Firebase Hosting): `https://cadastro-prontuariosocial-admin.web.app`
  - API (VPS): subdomínio HTTPS dedicado → `127.0.0.1:3107`

```
/opt/cadastro/{staging,prod}/releases/<sha>   releases versionadas da API (mantém as 5 mais recentes)
/opt/cadastro/{staging,prod}/current          symlink atômico para a release ativa
/var/lib/cadastro/{staging,prod}/cadastro.sqlite
/var/backups/cadastro/{staging,prod}/         backups agendados criptografados (.sqlite.gz.age)
/etc/cadastro/cadastro-{staging,prod}.env     variáveis de ambiente da API (0640 root:cadastro-api)
/etc/cadastro/backup.env                      configuração de backup offsite (0600 root:root)
/etc/cadastro/backup-age.pub                  apenas chave pública age1... (privada fora da VPS)
/usr/local/bin/cadastro-deploy                script de deploy API-only (deploy/cadastro-deploy.sh)
/usr/local/bin/cadastro-backup                backup online + criptografia + offsite (deploy/cadastro-backup.sh)
/usr/local/bin/cadastro-restore-test          validação de restore (deploy/cadastro-restore-test.sh)
systemd: cadastro-api-staging (127.0.0.1:3108) / cadastro-api (127.0.0.1:3107)
systemd: cadastro-tunnel-staging (Cloudflare Tunnel → https://api-cadastro-pcps.enzostana.space)
systemd: cadastro-backup@staging.timer / cadastro-backup@prod.timer (a cada 6 horas)
```

### Sites do Firebase Hosting (criar uma vez)

São quatro sites no projeto `cadastro-prontuario-smas`; os IDs precisam existir antes do primeiro deploy:

```bash
for site in cadastro-prontuariosocial cadastro-prontuariosocial-staging \
            cadastro-prontuariosocial-admin cadastro-prontuariosocial-admin-staging; do
  firebase hosting:sites:create "$site" --project cadastro-prontuario-smas
done
```

Cada URL `.web.app` e `.firebaseapp.com` também deve constar em *Origens JavaScript autorizadas* do
cliente OAuth e em `CADASTRO_CORS_ORIGINS` da API. O acesso aberto ao painel (sem login) só funciona
fora de produção: com `CADASTRO_ENV=production` a API exige login Google em `/admin/*`, `/requests` e exportações.

### Deploy automatizado via GitHub Actions (sem tokens estáticos)

Os workflows `.github/workflows/deploy-staging.yml` (push em `main`/`staging`) e
`.github/workflows/deploy-production.yml` (tag `v*`) executam:
1. **API na VPS** via SSH restrito (`sudo /usr/local/bin/cadastro-deploy <env> <sha>`).
2. **Dois sites no Firebase Hosting** (cadastro e painel admin, `build:cadastro` e `build:admin`) via **Workload Identity Federation (WIF)** — sem `FIREBASE_TOKEN`
   nem chave JSON estática.
3. **Smoke test** validando `/health`, `/orgs`, preflight CORS da origem Firebase, rotas SPA e PWA.

Variáveis e segredos do GitHub Environment (`staging` / `production`):
- **Variables:**
  - `CADASTRO_STAGING_API_URL` (`https://api-cadastro-pcps.enzostana.space`) ou `CADASTRO_PROD_API_URL`
  - `VITE_GOOGLE_CLIENT_ID` (ID público do cliente OAuth web — incluir as URLs do Firebase em *Origens JavaScript autorizadas* no Google Cloud Console)
  - `CADASTRO_WIF_PROVIDER` (Workload Identity Provider do projeto `cadastro-prontuario-smas`)
  - `CADASTRO_FIREBASE_SA` (Service Account autorizada a fazer deploy de Firebase Hosting)
- **Secrets:** `VPS_HOST`, `VPS_PORT`, `VPS_USER` (`cadastro-deploy`), `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS`

### Deploy manual / Smoke na VPS

```bash
sudo /usr/local/bin/cadastro-deploy staging <git-sha-40>

# Smoke da API + CORS (repita com o Origin do painel admin)
curl -fsS https://api-cadastro-pcps.enzostana.space/health
curl -fsS https://api-cadastro-pcps.enzostana.space/orgs >/dev/null
curl -fsS -I -X OPTIONS \
  -H "Origin: https://cadastro-prontuariosocial-staging.web.app" \
  -H "Access-Control-Request-Method: GET" \
  https://api-cadastro-pcps.enzostana.space/orgs
systemctl is-active cadastro-api-staging cadastro-tunnel-staging
```

## Consulta e Exportação

- `GET /requests?limit=2000&org_id=...&status=...` (aceita até 5.000 registros por página)
- `GET /requests/export?format=csv` (ou `format=json`, com filtros `org_id`, `status`, `since`, `until` — respeita RBAC por órgão e neutraliza Formula/CSV Injection)
- `GET /admin/db-status` (versão do schema, tamanho do SQLite/WAL, totais e fila de e-mail)

## E-mails de conclusão

Ao marcar uma solicitação como **Concluída (`FEITO`)**, a API enfileira o aviso em
`request_completion_mail` para o solicitante e o profissional (sem duplicar se forem o mesmo
e-mail) enviando o cartão HTML informando que a conta foi criada (ou atualizada) e que as
credenciais chegarão em breve por aquele mesmo e-mail. Deixe `CADASTRO_MAIL_WEBHOOK_URL` e
`CADASTRO_SMTP_HOST` vazios para manter a fila pausada.

### Opção 1 — Ponte Google Apps Script sobre HTTPS (padrão na VPS)

Veja o guia completo e o código em [docs/apps-script-email.md](apps-script-email.md) e
[docs/apps-script-email.gs](apps-script-email.gs). Configure `CADASTRO_MAIL_WEBHOOK_URL`,
`CADASTRO_MAIL_WEBHOOK_SECRET` e (se a VPS tiver IPv6 bloqueado) `CADASTRO_PREFER_IPV4=1`.

### Opção 2 — SMTP do Google ou relay local

Configure `CADASTRO_SMTP_HOST`, `CADASTRO_SMTP_PORT` (`587` STARTTLS ou `465` SSL),
`CADASTRO_SMTP_SECURITY=auto`, `CADASTRO_SMTP_USER`, `CADASTRO_SMTP_PASSWORD` e `CADASTRO_SMTP_FROM`.
*(Observação: muitas VPS bloqueiam portas SMTP `25`/`465`/`587` de saída; nesse caso use a Opção 1.)*

## Backup e Restore

Além do backup pré-deploy feito pelo `cadastro-deploy`, o backup automático agendado (a cada 6h)
gera snapshot online consistente, valida `PRAGMA integrity_check`, criptografa com `age` e pode
enviar cópia offsite via `rclone`:

```bash
sudo install -m 0755 deploy/cadastro-backup.sh /usr/local/bin/cadastro-backup
sudo install -m 0755 deploy/cadastro-restore-test.sh /usr/local/bin/cadastro-restore-test
sudo install -m 0644 deploy/cadastro-backup@.service deploy/cadastro-backup@.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now cadastro-backup@staging.timer   # ou cadastro-backup@prod.timer
```

1. **Gerar chave `age` (guarde a chave privada FORA da VPS):**
   ```bash
   age-keygen -o backup-age.key
   # Salve APENAS a linha pública "age1..." em /etc/cadastro/backup-age.pub na VPS
   ```
2. **Configurar destino offsite (opcional, recomendado):**
   ```bash
   sudo rclone config --config /etc/cadastro/rclone.conf
   sudo cp deploy/cadastro-backup.env.example /etc/cadastro/backup.env
   # Preencha CADASTRO_BACKUP_RCLONE_REMOTE=...
   ```
3. **Executar backup manual e testar restore:**
   ```bash
   sudo /usr/local/bin/cadastro-backup staging
   sudo /usr/local/bin/cadastro-restore-test /var/backups/cadastro/staging/cadastro-staging-*.sqlite.gz.age /caminho/backup-age.key
   ```

## Incidente / Rollback

1. Verificar serviço e logs da API:
   ```bash
   systemctl status cadastro-api-staging cadastro-tunnel-staging
   journalctl -u cadastro-api-staging -n 200 --no-pager
   ```
2. Rollback de API: apontar `/opt/cadastro/staging/current` para uma release anterior em
   `/opt/cadastro/staging/releases/` e rodar `sudo systemctl restart cadastro-api-staging`.
3. Rollback de frontend: restaurar versão anterior no console do Firebase Hosting (`cadastro-prontuario-smas`).
4. Rollback de banco: parar o serviço, restaurar backup validado de `/var/backups/cadastro/` e subir.
