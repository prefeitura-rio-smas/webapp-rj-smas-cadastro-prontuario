# Modelo de dados

SQLite (modo WAL) rodando na VPS. A base oficial é exclusiva do aplicativo — não há espelhamento em Google Sheets.

## Tabelas

| Tabela | Papel |
|---|---|
| `users` | conta `@prefeitura.rio`; `role` `admin` ou `preenchedor` (gestor e admin de órgão são vínculos). |
| `sessions` | sessões opacas temporárias (armazena apenas o hash SHA-256 do token). |
| `orgs` | órgãos (`slug`, `nome`, `sigla`, `ativo`). |
| `user_orgs` | vínculo gestor ↔ órgão (um usuário pode gerir mais de um). |
| `org_admins` | vínculo administrador de órgão ↔ órgão. |
| `units` | unidades por órgão. |
| `professional_types` | tipos de profissional por órgão. |
| `form_versions` / `org_forms` | versionamento e publicação dos formulários configuráveis por órgão. |
| `requests` | solicitação e estado atual (dados cadastrais + status operacional). |
| `request_form_answers` | respostas extras vinculadas à versão publicada do formulário. |
| `request_events` | auditoria imutável: payload original e cada mudança de status (antes/depois, autor, origem). |
| `request_completion_mail` | fila persistente de notificação HTML de conclusão. |
| `schema_migrations` | controle transacional de migrações SQL aplicadas (com checksum SHA-256). |

## Status

`PENDENTE` → `EM_ANDAMENTO` → `FEITO`; alternativos `JA_EXISTENTE` e `CANCELADO`.

## Migrações versionadas e views de consulta

- O schema base fica em `db/schema.sql` e as evoluções versionadas em `db/migrations/*.sql`, aplicadas transacionalmente no startup e rastreadas com checksum SHA-256 em `schema_migrations`.
- Views somente leitura prontas para consulta:
  - `v_requests_consulta`: solicitações com nomes de órgão/unidade/tipo de profissional, status da notificação e contagem de eventos.
  - `v_requests_consulta_sem_pii`: visão gerencial sem CPF, nascimento ou telefone.
  - `v_org_summary`: totais consolidados por órgão e status.
- Exportação via API: `GET /requests/export?format=csv|json` (respeita RBAC por órgão e neutraliza Formula/CSV Injection).

## Isolamento

- Toda query e exportação de solicitação é escopada: `master` vê tudo; gestor/admin de órgão vê apenas os órgãos vinculados; solicitante vê as próprias.
- A API valida o vínculo em cada requisição (não confia na UI).
- O CPF fica exclusivamente no SQLite da VPS (e nos backups criptografados); nenhum órgão vê o CPF de outro.
