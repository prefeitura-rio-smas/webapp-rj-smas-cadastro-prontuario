# Ponte de Planilhas via Google Apps Script (Sincronização SQLite → Google Drive)

Permite espelhar automaticamente as solicitações do SQLite nas **planilhas do Google Drive de cada órgão** sobre **HTTPS (porta 443)** com assinatura **HMAC-SHA256**, usando a conta oficial **`gdados.smas@prefeitura.rio`** — o mesmo padrão da [ponte de e-mail](apps-script-email.md).

- **Isolamento por órgão (LGPD):** cada órgão tem seu próprio `sheet_id` cadastrado na tabela `orgs`. A ponte grava apenas na planilha daquele órgão (nunca consolida CPFs de órgãos diferentes).
- **Idempotência:** a coluna `A` (`Protocolo`) é a chave única. Em `append`, não duplica linhas; em `update`, atualiza apenas as colunas operacionais (`Status`, `Observações`, `Atendido por`, `E-mail enviado`, `Atualizado em`) preservando anotações manuais do gestor.
- **Proteção contra Formula Injection:** a API sanitiza todas as células com `sanitize_sheet_cell()` antes de assinar o payload e a ponte grava como texto (`@`), preservando zeros à esquerda em CPF e matrícula.

## 1. Gerar o segredo compartilhado

No terminal (ou na VPS), gere uma chave aleatória dedicada para a ponte de planilhas:

```bash
openssl rand -hex 32
```

Guarde esse valor como **`CADASTRO_SHEETS_WEBHOOK_SECRET`**.

## 2. Criar e compartilhar a(s) planilha(s) no Google Drive

1. No Google Drive da conta **`gdados.smas@prefeitura.rio`**, crie uma planilha Google Sheets para o órgão (ex.: `Cadastro Prontuário — SMAS`).
2. Copie o **ID da planilha** na URL:
   `https://docs.google.com/spreadsheets/d/`**`<SHEET_ID>`**`/edit`
3. Compartilhe essa planilha apenas com os gestores/administradores daquele órgão (nunca com link público).
4. Cadastre o `sheet_id` e a `sheet_url` no órgão pelo painel administrativo (ou `PATCH /api/admin/orgs/{org_id}`).

> A aba **`Solicitações`** e o cabeçalho completo são criados automaticamente no primeiro envio.

## 3. Publicar o Web App no Google Apps Script

1. Acesse [script.google.com](https://script.google.com) logado em **`gdados.smas@prefeitura.rio`**.
2. Crie um **Novo projeto** (ex.: `Ponte Planilhas — Cadastro Prontuário Social`).
3. Substitua o conteúdo de `Code.gs` pelo código completo de [apps-script-sheets.gs](apps-script-sheets.gs).
4. Vá em **Configurações do projeto (engrenagem) → Propriedades do script → Adicionar propriedade**:
   - **`SHEETS_WEBHOOK_SECRET`**: cole o segredo gerado no passo 1.
   - **`ALLOWED_SHEET_IDS`** *(opcional, recomendado)*: lista separada por vírgula dos `sheet_id` autorizados (ex.: `1AbC...,1XyZ...`). Se ficar vazio, aceita qualquer planilha à qual a conta tenha acesso de edição.
5. No editor, selecione a função `autorizarPlanilhas` e clique em **Executar** uma vez para conceder permissão ao `SpreadsheetApp`.
6. Clique em **Implantar → Nova implantação → App da Web**:
   - **Executar como:** `Eu (gdados.smas@prefeitura.rio)`
   - **Quem pode acessar:** `Qualquer pessoa` *(a autenticação real é a assinatura HMAC-SHA256 + janela de 5 min)*.
7. Copie a URL gerada (`https://script.google.com/macros/s/.../exec`).

## 4. Ativar na VPS

Adicione ao arquivo de ambiente (`/etc/cadastro/cadastro-staging.env` ou `cadastro-prod.env`):

```env
CADASTRO_SHEETS_ENABLED=1
CADASTRO_SHEETS_WEBHOOK_URL=https://script.google.com/macros/s/SEU_ID/exec
CADASTRO_SHEETS_WEBHOOK_SECRET=<MESMO_SEGREDO_DO_PASSO_1>
CADASTRO_PREFER_IPV4=1
```

Reinicie o serviço:

```bash
sudo systemctl restart cadastro-api-staging   # ou cadastro-api em produção
```

## 5. Sincronizar registros já existentes (Backfill) e monitorar

Se o órgão já possuía solicitações no SQLite antes de configurar a planilha:

- **Enfileirar histórico do órgão:** `POST /api/admin/orgs/{org_id}/sheet-sync/backfill`
- **Consultar fila de sincronização:** `GET /api/admin/sheet-sync` (aceita `?status=error` ou `?org_id=...`)
- **Reenviar item com erro:** `POST /api/admin/sheet-sync/{sync_id}/retry`
- **Status geral do banco e filas:** `GET /api/admin/db-status`
