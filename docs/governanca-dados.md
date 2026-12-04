# Governança de dados

## Dados pessoais

A solicitação contém CPF, data de nascimento, telefone, e-mails, nome e nome social — dados
pessoais de profissionais. Regras:

- **Finalidade:** cadastro/acesso ao Prontuário Carioca de Proteção Social.
- **Minimização/Fase de teste:** staging só com dados sintéticos; nenhum dado real da SMAS é
  migrado antes da validação do front (F6/F7).
- **Isolamento por órgão:** o CPF e os demais dados ficam no SQLite e na planilha exclusiva do
  órgão. Gestor de um órgão não acessa dados de outro.
- **Planilhas:** uma por órgão, compartilhada manualmente pelo responsável; sem cópia consolidada
  com CPF.
- **Auditoria:** `request_events` guarda original e alterações (autor, data, origem).
- **Logs:** a API não registra CPF/telefone/e-mail em log; mensagens de erro não ecoam o payload.
- **Retenção:** definir com o data owner/DPO antes da produção (proposta: enquanto durar o vínculo +
  prazo legal; revisar na F6).
- **Direitos do titular:** canal do GDS/SMAS; o registro permite localizar e corrigir.

## Acessos

| Perfil | Pode |
|---|---|
| Solicitante (@prefeitura.rio) | criar solicitações, ver as próprias. |
| Gestor (por órgão) | Consultar e criar solicitações nos órgãos em que tem vínculo de gestão. |
| Administrador de órgão | Criar e editar unidades e tipos de profissional e atualizar o status das solicitações nos órgãos que administra. |
| Super admin (GDS) | órgãos, gestores, todas as solicitações, sync, auditoria. |

O Google Identity Services restringe o login a `@prefeitura.rio`; o backend verifica o ID token com chaves públicas do Google e reforça o domínio antes de emitir a sessão SQLite.

## Segredos

- Variáveis sensíveis (`CADASTRO_MAIL_WEBHOOK_SECRET`, `CADASTRO_WORKSPACE_TICKET_SECRET`, credenciais do túnel Cloudflare) ficam em `/etc/cadastro/` com permissão `600`/`640`, nunca versionadas.
- O `VITE_GOOGLE_CLIENT_ID` é público (identificador do cliente OAuth web, não é segredo).
- Chave SSH do deploy automatizado (`cadastro-deploy`) restrita no GitHub Environment `staging` e em `sudoers` apenas ao script `/usr/local/bin/cadastro-deploy`.
- CI com Gitleaks, Dependabot e CodeQL ativos.

## Gate de produção (F6)

- Aprovação do data owner e do DPO para CPF/nascimento.
- Retenção e política de compartilhamento das planilhas assinadas.
- Backup testado e runbook de incidente.
