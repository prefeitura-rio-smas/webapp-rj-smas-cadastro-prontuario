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

## Sincronização com Google Drive / Planilhas (`sheet_sync`)

Veja o guia completo em [docs/apps-script-sheets.md](apps-script-sheets.md) e o script em
[docs/apps-script-sheets.gs](apps-script-sheets.gs). Com `CADASTRO_SHEETS_ENABLED=1`,
`CADASTRO_SHEETS_WEBHOOK_URL` e `CADASTRO_SHEETS_WEBHOOK_SECRET` configurados, a API espelha cada
solicitação exclusivamente na planilha do próprio órgão (`orgs.sheet_id`).

Para consulta ad-hoc e exportação autenticada (respeitando RBAC por órgão):
- `GET /api/requests/export?format=csv` (ou `format=json`, com filtros `org_id`, `status`, `since`, `until`)
- `GET /api/admin/db-status` (versão de schema, tamanho do banco e resumo das filas)
- `GET /api/admin/sheet-sync` / `POST /api/admin/sheet-sync/{id}/retry` / `POST /api/admin/orgs/{org_id}/sheet-sync/backfill`

## Backup e Restore

Além do backup pré-deploy feito pelo `cadastro-deploy`, instale o backup automático agendado
(criptografado com `age` e envio offsite opcional para o Google Drive via `rclone`):

```bash
sudo install -m 0755 deploy/cadastro-backup.sh /usr/local/bin/cadastro-backup
sudo install -m 0755 deploy/cadastro-restore-test.sh /usr/local/bin/cadastro-restore-test
sudo install -m 0644 deploy/cadastro-backup@.service deploy/cadastro-backup@.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now cadastro-backup@staging.timer   # ou cadastro-backup@prod.timer
```

1. **Gerar chave `age` (fora da VPS ou mover a privada para cofre seguro):**
   ```bash
   age-keygen -o backup-age.key
   # Copie APENAS a linha pública "age1..." para /etc/cadastro/backup-age.pub na VPS
   ```
2. **Configurar destino offsite no Google Drive (opcional, recomendado):**
   ```bash
   sudo rclone config --config /etc/cadastro/rclone.conf
   sudo cp deploy/cadastro-backup.env.example /etc/cadastro/backup.env
   # Preencha CADASTRO_BACKUP_RCLONE_REMOTE=gdrive-smas:Backups-Cadastro-PCSS
   ```
3. **Executar backup manual e testar restore:**
   ```bash
   sudo /usr/local/bin/cadastro-backup staging
   sudo /usr/local/bin/cadastro-restore-test /var/backups/cadastro/staging/cadastro-staging-*.sqlite.gz.age /caminho/backup-age.key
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
