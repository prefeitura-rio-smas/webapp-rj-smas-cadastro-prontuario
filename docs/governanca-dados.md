# Governança de dados

## Dados pessoais

A solicitação contém CPF, data de nascimento, telefone, e-mails, nome e nome social — dados
pessoais de profissionais. Regras:

- **Finalidade:** cadastro/acesso ao Prontuário Carioca de Proteção Social.
- **Minimização/Fase de teste:** staging só com dados sintéticos; nenhum dado real da SMAS é
  migrado antes da validação do front (F6/F7).
- **Isolamento por órgão:** o CPF e os demais dados ficam exclusivamente no SQLite da VPS (e nos
  backups criptografados). Gestor de um órgão não acessa nem exporta dados de outro.
- **Exportação controlada:** `GET /requests/export` aplica o mesmo RBAC da listagem e neutraliza
  Formula/CSV Injection antes de gerar CSV.
- **Auditoria:** `request_events` guarda original e alterações (autor, data, origem).
- **Logs:** a API não registra CPF/telefone/e-mail nem tokens em log; mensagens de erro não ecoam o payload.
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

## Segredos e Política Zero-Token Exposto

- Variáveis sensíveis (`CADASTRO_MAIL_WEBHOOK_SECRET`, `CADASTRO_WORKSPACE_TICKET_SECRET`, credenciais do túnel Cloudflare e configuração `rclone`) ficam em `/etc/cadastro/` com permissão `600`/`640`, nunca versionadas.
- O bundle do Firebase Hosting (`web/dist`) contém apenas `VITE_API_URL` e `VITE_GOOGLE_CLIENT_ID` (ambos públicos). Nenhum token estático ou API key é embutido no frontend.
- Deploy do Firebase Hosting no GitHub Actions usa **Workload Identity Federation (WIF)** com credenciais OIDC efêmeras — zero `FIREBASE_TOKEN` ou chave JSON estática.
- Chave SSH do deploy automatizado (`cadastro-deploy`) restrita no GitHub Environment e em `sudoers` apenas ao script `/usr/local/bin/cadastro-deploy`.
- CI com Gitleaks, Dependabot e CodeQL ativos.

## Gate de produção (F6)

- Aprovação do data owner e do DPO para CPF/nascimento.
- Retenção definida e política de exportação assinada.
- Backup criptografado testado e runbook de incidente validado.
