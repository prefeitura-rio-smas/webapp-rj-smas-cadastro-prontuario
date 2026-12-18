# Produção e backup no Cloudflare R2

## Primeiro deploy

Use uma VPS separada da homologação, com Git, Node.js 22, npm, uv, Python 3.13,
curl e systemd. Crie o usuário de sistema `cadastro-api`, com grupo de mesmo nome.
Prepare `/etc/cadastro/cadastro-prod.env` a partir do
[exemplo](cadastro-prod.env.example). Configure o cliente OAuth institucional para o
domínio de produção e a conta Master inicial. O frontend usa o mesmo ID público
do cliente OAuth que a API.

Instale o script e a unidade na VPS de produção.

```bash
sudo install -m 0755 deploy/cadastro-deploy.sh /usr/local/bin/cadastro-deploy
sudo install -m 0644 deploy/cadastro-api.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable cadastro-api.service
```

Configure o ambiente `production` no GitHub com a variável `PROD_URL` e os
segredos `VPS_HOST`, `VPS_PORT`, `VPS_USER`, `VPS_SSH_KEY` e
`VPS_KNOWN_HOSTS` da VPS de produção. Restrinja a publicação à `main` no
ambiente e conceda à conta SSH do deploy o comando
`sudo /usr/local/bin/cadastro-deploy prod <sha>` conforme a política do servidor.
O proxy HTTPS encaminha o tráfego para `127.0.0.1:3107`. Mantenha acesso restrito
à equipe e ao runner do smoke durante a validação.

Dispare **Deploy production** na `main` após o CI e o smoke de staging.
No primeiro boot o FastAPI cria `/var/lib/cadastro/prod/cadastro.sqlite` a partir
de `db/schema.sql`. Em bancos existentes ou restaurados, o mesmo arquivo fornece
as revisões pendentes. Antes de cadastrar órgãos ou autenticar usuários, confira o
schema em `/api/health` e confirme que `orgs`, `users` e `requests` têm zero
registros.

```bash
curl -fsS http://127.0.0.1:3107/api/health
sudo bash deploy/cadastro-restore-test.sh /var/lib/cadastro/prod/cadastro.sqlite
```

O deploy prepara Web e API em um diretório próprio para cada tentativa. Após a
troca de `current`, falhas no reinício ou no smoke local reativam a versão
anterior e verificam sua saúde. O rollback troca o código e conserva o SQLite
compartilhado, por isso novas migrações precisam permitir a reativação da versão
anterior. O deploy guarda até 14 cópias locais criptografadas do banco feitas
antes da troca. Configure o age e a chave pública na VPS antes de publicar uma
nova versão com o banco já criado.

## Repositório Restic no Cloudflare R2

Instale Restic, age e rclone 1.75.0 ou posterior, que inclui a correção de
isolamento do diretório servido pelo backend Restic.
[Correção no rclone](https://github.com/rclone/rclone/security/advisories/GHSA-45pq-889g-fcgh)

No painel da Cloudflare (cota gratuita Standard de 10 GB/mês, 1 milhão de
operações Class A e egress gratuito), crie um bucket privado no **R2** e gere
um **R2 API Token** com permissão **Object Read & Write** restrita apenas a
esse bucket.
[Cloudflare R2 com rclone](https://developers.cloudflare.com/r2/examples/rclone/)

Na VPS, prepare os arquivos em `/etc/cadastro/` com permissão `0600` (acessíveis
apenas a `root`):

- `/etc/cadastro/rclone-r2-prod.conf` a partir de [rclone-r2.conf.example](rclone-r2.conf.example)
- `/etc/cadastro/restic-prod.password` com a senha forte do repositório (guarde cópia no cofre da equipe)
- `/etc/cadastro/backup-prod.env` a partir de [cadastro-backup.env.example](cadastro-backup.env.example)
- `/etc/cadastro/backup-age.pub` apenas com a chave pública (`age1...`) para a cópia local de emergência (guarde a chave privada no cofre da equipe)

Copie os modelos, preencha as credenciais e inicialize o repositório uma vez:

```bash
sudo mkdir -p /etc/cadastro
sudo install -d -m 0700 /var/backups/cadastro
sudo install -m 0600 deploy/rclone-r2.conf.example /etc/cadastro/rclone-r2-prod.conf
sudo install -m 0600 deploy/cadastro-backup.env.example /etc/cadastro/backup-prod.env
# Edite /etc/cadastro/rclone-r2-prod.conf e /etc/cadastro/backup-prod.env com seu bucket e credenciais R2.
# Grave a senha forte do Restic em /etc/cadastro/restic-prod.password (chmod 0600)
# e a chave pública age em /etc/cadastro/backup-age.pub (chmod 0644).

sudo env RCLONE_CONFIG=/etc/cadastro/rclone-r2-prod.conf \
  restic -r rclone:r2:<nome-do-bucket>/prod \
  --password-file /etc/cadastro/restic-prod.password \
  -o 'rclone.args=serve restic --stdio --append-only' init
```

Instale a rotina e execute o primeiro backup no bucket real antes de liberar o
formulário ao público. Valide também o login institucional no domínio de produção.

```bash
sudo install -m 0755 deploy/cadastro-backup.sh /usr/local/bin/cadastro-backup
sudo install -m 0644 deploy/cadastro-backup@.service deploy/cadastro-backup@prod.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl start cadastro-backup@prod.service
sudo journalctl -u cadastro-backup@prod.service -n 50 --no-pager
sudo systemctl enable --now cadastro-backup@prod.timer
systemctl list-timers cadastro-backup@prod.timer
```

O serviço envia ao Restic a cópia SQLite consistente após validar integridade
e chaves estrangeiras. O Restic deduplica e criptografa a cópia antes do envio,
e o rclone opera em modo `append-only`. Cada envio bem-sucedido gera um ponto
completo de restauração no Cloudflare R2. Todos esses pontos são preservados. A
rotação diária se aplica apenas às cópias locais de emergência em
`/var/backups/cadastro/prod`, com 28 arquivos por padrão.
[Restic com rclone](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html#other-services-via-rclone) · [Modo append-only](https://rclone.org/commands/rclone_serve_restic/)

## Homologação e restauração por ID

Use um SQLite com dados sintéticos e um prefixo Restic separado (`/staging`)
no R2. Configure a rotina de homologação com os caminhos próprios em
`/etc/cadastro/backup.env` ou passe outro arquivo via `CADASTRO_BACKUP_ENV` a
um serviço transitório do systemd. Nesse segundo caso, defina também
`CADASTRO_DB_FILE` e `CADASTRO_BACKUP_DIR` para apontar para arquivos de teste
isolados. Envie uma versão, faça uma alteração conhecida no SQLite e envie a
segunda versão.

Na máquina autorizada a restaurar, defina o repositório e o arquivo de senha em
`RESTIC_REPOSITORY` e `RESTIC_PASSWORD_FILE`, e aponte `RCLONE_CONFIG` para o
arquivo `rclone-r2-prod.conf`. Liste os snapshots e repita a restauração abaixo
para cada um dos dois IDs, usando um diretório novo a cada execução.

```bash
restic -o 'rclone.args=serve restic --stdio --append-only' snapshots
restore_dir=$(mktemp -d)
restic -o 'rclone.args=serve restic --stdio --append-only' \
  restore "$snapshot_id" --target "$restore_dir" --verify
deploy/cadastro-restore-test.sh "$restore_dir/cadastro.sqlite"
```

Compare as contagens e a alteração conhecida nas duas cópias. Depois, use
um remote inexistente na configuração isolada para simular falha de envio.
Confirme no `journalctl -u <unidade-de-teste>` que o serviço falhou e, com a
configuração válida, confirme que o ID do último snapshot ainda aparece e
permite restauração.
