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

## E-mails de conclusão

Ao marcar uma solicitação como **Concluída (`FEITO`)**, a API enfileira o aviso em
`request_completion_mail` para o solicitante e o profissional (sem duplicar se forem o mesmo
e-mail) informando que a conta foi criada (ou atualizada, no caso de alteração). Deixe
`CADASTRO_MAIL_WEBHOOK_URL` e `CADASTRO_SMTP_HOST` vazios para manter a fila pausada.

### Opção 1 — Ponte Google Apps Script sobre HTTPS (recomendada em VPS sem porta SMTP)

Veja o guia completo e o código `Code.gs` em [docs/apps-script-email.md](apps-script-email.md).
Configure `CADASTRO_MAIL_WEBHOOK_URL` e `CADASTRO_MAIL_WEBHOOK_SECRET` no `.env` da API (`chmod 600`).

### Opção 2 — SMTP do Google (Gmail / Google Workspace)

1. Na conta Google emissora (ex.: conta institucional `@prefeitura.rio` ou Gmail dedicado), ative a
   **Verificação em duas etapas** e gere uma **Senha de app** (16 caracteres) em
   *Conta Google → Segurança → Senhas de app*.
2. Configure no `.env` da API (arquivo `600`, fora do repositório):

~~~ini
CADASTRO_SMTP_HOST=smtp.gmail.com
CADASTRO_SMTP_PORT=587
CADASTRO_SMTP_SECURITY=auto
CADASTRO_SMTP_USER=seu-remetente@prefeitura.rio
CADASTRO_SMTP_PASSWORD=senha-de-app-de-16-caracteres
CADASTRO_SMTP_FROM=Cadastro Prontuário Social <seu-remetente@prefeitura.rio>
~~~

- `CADASTRO_SMTP_SECURITY=auto` ativa **STARTTLS** automaticamente na porta `587` (ou **SSL/TLS**
  direto na porta `465`).
- Se `CADASTRO_SMTP_FROM` ficar vazio com `CADASTRO_SMTP_USER` preenchido, o remetente usa o
  próprio `CADASTRO_SMTP_USER`.
- Em caso de falha de autenticação (`535`), o item vai direto para `verificar` sem retentar em
  loop; falhas temporárias (`4xx`/rede) seguem a fila de retentativas (`60s`, `5min`, `30min`).

### Opção 3 — Prévia local ou Postfix próprio

Na prévia, configure `CADASTRO_SMTP_HOST=127.0.0.1`, `CADASTRO_SMTP_PORT` com a porta de uma caixa
SMTP de teste (ex.: `25` ou `1025`, com `CADASTRO_SMTP_SECURITY=none`) e `CADASTRO_SMTP_FROM` com um
endereço de teste. Use uma cópia com dados sintéticos.

Para a entrega real, instale os pacotes postfix, opendkim e opendkim-tools na VPS de envio.
No Postfix, configure myhostname com o nome público associado ao IP de saída e aplique estes
parâmetros no main.cf.

~~~ini
inet_interfaces = loopback-only
mynetworks = 127.0.0.0/8, [::1]/128
smtpd_relay_restrictions = permit_mynetworks, reject
mydestination = localhost
relayhost =
smtp_tls_security_level = may
smtpd_milters = inet:127.0.0.1:8891
milter_default_action = tempfail
~~~

Configure o OpenDKIM em modo de assinatura com socket inet:8891@127.0.0.1 e uma chave para o
domínio autorizado de CADASTRO_SMTP_FROM. Inclua o seletor e a chave pública no DNS. Antes de
habilitar o worker, verifique TCP/25 de saída, DNS direto e reverso do host, SPF, DKIM e DMARC.
Use um remetente monitorado para receber devoluções. Na API, aponte o SMTP para 127.0.0.1:25
e confirme o recebimento em caixas controladas.

O painel indica quando o Postfix aceitou a mensagem. Para acompanhar a entrega ao servidor
destinatário, consulte a fila com postqueue -p e os logs do Postfix. Para uma notificação que
requer verificação, confira os logs antes de autorizar qualquer reenvio.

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
