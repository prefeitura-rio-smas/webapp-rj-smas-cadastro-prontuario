# Governança de dados e LGPD

## Dados pessoais e base legal

A solicitação contém nome completo, nome social, CPF, data de nascimento, telefone, e-mail profissional e dados funcionais (além de sexo biológico e identidade de gênero no modelo SMAS) — dados pessoais de profissionais tratados sob a **Lei Geral de Proteção de Dados (Lei nº 13.709/2018)**.

- **Controlador:** Secretaria Municipal de Assistência Social (SMAS / Prefeitura da Cidade do Rio de Janeiro).
- **Finalidade e base legal:** criação, atualização e auditoria de contas de acesso ao Prontuário Carioca de Proteção Social (Art. 7º, II e III — cumprimento de obrigação legal e execução de políticas públicas), com ciência explícita e Aviso de Privacidade na tela `/cadastro`.
- **Base oficial única (sem Google Sheets):** todos os dados ficam centralizados exclusivamente no SQLite WAL da VPS e nos backups criptografados.
- **Isolamento por órgão (RBAC no backend):** toda consulta (`GET /api/requests*`) e exportação (`GET /api/requests/export`) aplica RBAC por órgão e perfil diretamente na API. Gestor de um órgão não visualiza nem exporta dados de outro.
- **Auditoria completa:**
  - `request_events` registra criação, mudanças de status, observações e anonimizações (autor, data/hora, origem, antes/depois).
  - `export_audit_logs` registra toda exportação CSV/JSON (`GET /api/requests/export`) com autor, formato, filtros aplicados, quantidade de registros e data/hora (`GET /api/admin/audit/exports`).
- **Logs e cache sem PII:** a API sanitiza erros de validação (`422`) para nunca ecoar CPF/telefone/e-mail, envia `Cache-Control: no-store` em respostas da API e o Service Worker (`sw.js`) não faz cache de `/api/*`.
- **Direitos do titular (Art. 18):** canal da Gerência de Dados (`gdados.smas@prefeitura.rio`). O perfil Master dispõe da ação **Anonimizar dados (LGPD)** (`POST /api/requests/{id}/anonymize`), que remove definitivamente os campos de PII e respostas extras preservando apenas protocolo e indicadores estatísticos.
- **Retenção:** definir prazo formal com o data owner/DPO antes da produção (proposta: enquanto durar o vínculo + prazo legal).

## Perfis de acesso

| Perfil | Autenticação | Permissões |
|---|---|---|
| **Preenchedor / Solicitante** | Google Identity Services (`@prefeitura.rio`) em `/cadastro` (ou e-mail/senha cadastrado pelo Master) | Criar solicitações e acompanhar as próprias em `/minhas-solicitacoes`. |
| **Gestor local** | E-mail e senha (`scrypt`) em `/painel` | Consultar e criar solicitações nos órgãos em que tem vínculo de gestão. |
| **Administrador de órgão** | E-mail e senha (`scrypt`) em `/painel` | Gerenciar unidades, tipos de profissional e status das solicitações nos órgãos que administra. |
| **Master (GDS)** | E-mail e senha (`scrypt`) em `/painel` | Órgãos, usuários/perfis, formulários, fila global, auditoria de exportações e anonimização LGPD. |

## Segredos e infraestrutura (100% VPS)

- Variáveis sensíveis (`CADASTRO_MAIL_WEBHOOK_SECRET`, `CADASTRO_WORKSPACE_TICKET_SECRET`, `CADASTRO_BOOTSTRAP_ADMIN_PASSWORD`, credenciais do túnel Cloudflare e configuração `rclone`) ficam em `/etc/cadastro/` com permissão `600`/`640`, nunca versionadas.
- Senhas de usuários do painel são armazenadas exclusivamente como hash `scrypt` com salt aleatório por usuário; tokens de sessão são armazenados como hash SHA-256 com TTL e revogados imediatamente ao desativar a conta ou alterar senha.
- Backups agendados a cada 6h (`cadastro-backup@.timer`) validam `PRAGMA integrity_check` e `PRAGMA foreign_key_check` e suportam criptografia assimétrica com `age` (`/etc/cadastro/backup-age.pub`, chave privada fora da VPS) + envio offsite via `rclone`.
- Chave SSH do deploy automatizado (`cadastro-deploy`) restrita no GitHub Environment e em `sudoers` apenas ao script `/usr/local/bin/cadastro-deploy`.
- CI com Gitleaks, Dependabot e CodeQL ativos.

## Gate de produção (F6)

- Aprovação do data owner e do Encarregado/DPO (RIPD e base legal para CPF, data de nascimento e campos sensíveis).
- Prazo formal de retenção e política de exportação assinados.
- Chave pública `age` instalada em `/etc/cadastro/backup-age.pub` e teste de restore validado (`cadastro-restore-test`).
