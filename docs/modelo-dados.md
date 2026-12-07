# Modelo de dados

SQLite. A base oficial é o app; as planilhas dos órgãos são cópias de trabalho editáveis.

## Tabelas

| Tabela | Papel |
|---|---|
| `users` | conta @prefeitura.rio; `role` `super_admin` ou `solicitante` (gestor é vínculo). |
| `orgs` | órgãos; `slug`, `nome`, `sigla`, `sheet_id`/`sheet_url` (F4). |
| `user_orgs` | vínculo gestor ↔ órgão (um usuário pode gerir mais de um). |
| `units` | unidades por órgão. |
| `professional_types` | tipos de profissional por órgão. |
| `requests` | solicitação e estado atual (dados da SMAS + status operacional). |
| `request_events` | auditoria: original, criação, mudanças de status e sync (antes/depois, autor, origem). |
| `sheet_sync` | fila de operações na planilha do órgão (`append`/`update`), consumida na F4. |

## Prova real (DB) × planilha

- O **SQLite é a prova real**. O `request_events` guarda o payload original do formulário
  (`origem=form`) e cada mudança (`origem=api`/`sheet`) com antes/depois e autor.
- A **planilha é a cópia editável** do órgão. O app só acrescenta linhas novas; não sobrescreve o
  que o gestor editou.
- O **read-back** (F4) lê a planilha pelo `ID/Protocolo` e atualiza o SQLite; se o gestor apagar uma
  linha, o registro permanece no DB e o sync sinaliza.
- Se o gestor editar qualquer coluna, a edição é importada como um evento novo; o valor original
  nunca é perdido.

## Status

`PENDENTE` → `EM_ANDAMENTO` → `FEITO`; alternativos `JA_EXISTENTE` e `CANCELADO`.
`email_enviado` é campo separado (manual na planilha), para o gestor marcar o envio.

## Migrações versionadas e views de consulta

- O schema base fica em `db/schema.sql` e as evoluções versionadas em `db/migrations/*.sql`, aplicadas transacionalmente no startup e rastreadas com checksum SHA-256 em `schema_migrations`.
- Views somente leitura prontas para consulta:
  - `v_requests_consulta`: solicitações com nomes de órgão/unidade/tipo de profissional, status da notificação e contagem de eventos.
  - `v_requests_consulta_sem_pii`: visão gerencial sem CPF, nascimento ou telefone.
  - `v_org_summary`: totais consolidados por órgão e status.
- Exportação via API: `GET /api/requests/export?format=csv|json` (respeita RBAC por órgão e neutraliza Formula/CSV Injection).

## Isolamento

- Toda query de solicitação é escopada: `super_admin` vê tudo; gestor vê os órgãos vinculados;
  solicitante vê as próprias.
- A API valida o vínculo em cada requisição (não confia na UI).
- O CPF fica no DB e na planilha **do próprio órgão**; nenhum órgão vê o CPF de outro.
