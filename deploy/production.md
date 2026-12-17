# Produção e backup no GDados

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

## Repositório Restic

Instale Restic, age e rclone 1.75.0 ou posterior, que inclui a correção de
isolamento do diretório servido pelo backend Restic.
[Correção no rclone](https://github.com/rclone/rclone/security/advisories/GHSA-45pq-889g-fcgh)

Com a conta institucional, crie o remote `gdados`
para a pasta compartilhada do GDados. Caso ela pertença a um Drive compartilhado,
selecione esse Drive na configuração do remote. Reserve uma subpasta exclusiva
para produção e outra para homologação.
[Configuração do Google Drive no rclone](https://rclone.org/drive/)

Na VPS, use `/var/lib/cadastro-backup/prod/rclone.conf` com permissão `0600`.
O diretório de estado permite que o rclone atualize o token OAuth durante a
execução do serviço. Entregue a senha Restic pelo cofre da equipe e coloque
uma cópia em `/etc/cadastro/restic-prod.password`, acessível apenas a root
(`0600`). Configure `/etc/cadastro/backup-prod.env` a partir do
[exemplo](cadastro-backup.env.example) e use a chave pública age para a cópia
local de emergência. Guarde a chave privada age no cofre.

Inicialize o repositório uma vez, com os caminhos do exemplo.

```bash
sudo install -d -m 0700 /var/lib/cadastro-backup/prod /var/backups/cadastro
sudo rclone config --config /var/lib/cadastro-backup/prod/rclone.conf
sudo chmod 0600 /var/lib/cadastro-backup/prod/rclone.conf
sudo env RCLONE_CONFIG=/var/lib/cadastro-backup/prod/rclone.conf \
  restic -r rclone:gdados:Backups-Cadastro-PCSS/prod \
  --password-file /etc/cadastro/restic-prod.password \
  -o 'rclone.args=serve restic --stdio --append-only' init
```

Instale a rotina e execute o primeiro backup na pasta real antes de liberar o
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
e chaves estrangeiras. O Restic deduplica e criptografa a cópia, e o rclone
opera em modo `append-only`. Cada envio bem-sucedido gera um ponto completo
de restauração no GDados. Todos esses pontos são preservados. A rotação diária
se aplica apenas às cópias de emergência em `/var/backups/cadastro/prod`, com
28 arquivos por padrão.
[Restic com rclone](https://restic.readthedocs.io/en/stable/030_preparing_a_new_repo.html#other-services-via-rclone) · [Modo append-only](https://rclone.org/commands/rclone_serve_restic/)

## Homologação e restauração por ID

Use um SQLite com dados sintéticos e um repositório Restic separado. Configure
a rotina de homologação com os caminhos próprios em `/etc/cadastro/backup.env`
ou passe outro arquivo via `CADASTRO_BACKUP_ENV` a um serviço transitório
do systemd. Nesse segundo caso, defina também `CADASTRO_DB_FILE` e
`CADASTRO_BACKUP_DIR` para apontar para arquivos de teste isolados. Envie uma
versão, faça uma alteração conhecida no SQLite e envie a segunda versão.

Na máquina autorizada a restaurar, defina o remote e o arquivo de senha do
repositório em `RESTIC_REPOSITORY` e `RESTIC_PASSWORD_FILE`. Aponte
`RCLONE_CONFIG` para o arquivo da conta institucional. Liste os snapshots e
repita a restauração abaixo para cada um dos dois IDs, usando um diretório novo
a cada execução.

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
