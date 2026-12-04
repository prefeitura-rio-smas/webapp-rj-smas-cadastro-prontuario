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

## Infraestrutura na VPS (100% VPS)

O frontend (`web/dist`, incluindo PWA) e a API (`/api/*`) rodam juntos no mesmo serviço `systemd`
via `CADASTRO_WEB_DIST`, evitando CORS entre domínios separados e eliminando qualquer dependência de
Firebase Hosting.

```
/opt/cadastro/{staging,prod}/releases/<sha>   releases versionadas (mantém as 5 mais recentes)
/opt/cadastro/{staging,prod}/current          symlink atômico para a release ativa
/var/lib/cadastro/{staging,prod}/cadastro.sqlite
/var/backups/cadastro/                        backups automáticos pré-deploy (mantém 14)
/etc/cadastro/cadastro-{staging,prod}.env     variáveis de ambiente (0640 root:cadastro-api)
/usr/local/bin/cadastro-deploy                script de deploy (deploy/cadastro-deploy.sh)
systemd: cadastro-api-staging (127.0.0.1:3108) / cadastro-api (127.0.0.1:3107)
systemd: cadastro-tunnel-staging (Cloudflare Tunnel → https://smas.enzostana.space)
```

### Deploy automatizado via GitHub Actions

O workflow `.github/workflows/deploy-staging.yml` dispara automaticamente em `push` para `main`
ou `staging` (além de disparo manual via `workflow_dispatch`) usando o environment `staging` no GitHub:

- **Variable:** `STAGING_URL` (`https://smas.enzostana.space`)
- **Secrets:** `VPS_HOST`, `VPS_PORT`, `VPS_USER` (`cadastro-deploy`), `VPS_SSH_KEY`, `VPS_KNOWN_HOSTS`

O usuário `cadastro-deploy` tem permissão `sudo` restrita exclusivamente a
`/usr/local/bin/cadastro-deploy staging *` e `/usr/local/bin/cadastro-deploy prod *`.

### Deploy manual / Smoke na VPS

```bash
sudo /usr/local/bin/cadastro-deploy staging <git-sha-40>

# Smoke
curl -fsS https://smas.enzostana.space/api/health
curl -fsS https://smas.enzostana.space/api/orgs >/dev/null
curl -fsS https://smas.enzostana.space/manifest.webmanifest >/dev/null
systemctl is-active cadastro-api-staging cadastro-tunnel-staging
```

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

O `cadastro-deploy` faz backup automático antes de cada release. Para backup/teste manual:

```bash
python3 -c "import sqlite3; s=sqlite3.connect('/var/lib/cadastro/staging/cadastro.sqlite'); d=sqlite3.connect('/var/backups/cadastro/manual.sqlite'); s.backup(d); d.close(); s.close()"
python3 -c "import sqlite3; db=sqlite3.connect('/var/backups/cadastro/manual.sqlite'); print(db.execute('PRAGMA integrity_check').fetchall(), db.execute('SELECT count(*) FROM requests').fetchone())"
```

## Incidente / Rollback

1. Verificar serviço e logs:
   ```bash
   systemctl status cadastro-api-staging cadastro-tunnel-staging
   journalctl -u cadastro-api-staging -n 200 --no-pager
   ```
2. Rollback de release: apontar `/opt/cadastro/staging/current` para uma release anterior em
   `/opt/cadastro/staging/releases/` e rodar `sudo systemctl restart cadastro-api-staging`.
3. Rollback de banco: parar o serviço, restaurar backup validado de `/var/backups/cadastro/` e subir.
