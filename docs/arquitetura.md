# Arquitetura — Cadastro Prontuário Social

## Objetivo

Substituir o formulário único da SMAS (Google Forms + planilha + Apps Script) por uma plataforma
multi-órgão:

- cada órgão tem **administradores de órgão** responsáveis por unidades, tipos de profissional e
  perguntas adicionais do formulário;
- o gestor consulta e atua nas solicitações dos órgãos em que tem vínculo;
- o solicitante escolhe o órgão e vê apenas as listas e o formulário publicado daquele órgão;
- a base oficial é o **SQLite WAL** na VPS (sem dependência de Google Sheets), com exportação
  CSV/JSON via API respeitando RBAC por órgão; ao concluir uma solicitação (`FEITO`), o sistema
  enfileira e envia automaticamente um e-mail HTML institucional pela ponte Google Apps Script (ou SMTP).

## Diagrama

```
Solicitante / Gestor / Admin (@prefeitura.rio)
        │ HTTPS (mesma origem)
        ▼
VPS — Cloudflare Tunnel / Caddy TLS (`smas.enzostana.space`)
   └── FastAPI unificado (Web + API, 1 worker, systemd, CADASTRO_WEB_DIST → web/dist)
        ├── /cadastro, /minhas-solicitacoes   (formulário público + acompanhamento)
        ├── /painel, /, /admin/*, /gestor/*   (painel administrativo e gestão)
        ├── /api/*                            (API REST com RBAC por órgão + exportação CSV/JSON)
        ├── SQLite WAL + migrações versionadas (`db/migrations/`) + views read-only
        ├── Worker `request_completion_mail` → Ponte Google Apps Script (HTTPS) ou SMTP
        └── Backup agendado a cada 6h (`sqlite3.backup()` + `age` + `rclone`)
```

## Decisões

| Tema | Decisão |
|---|---|
| Frontend | React 19 + Vite + TypeScript + TanStack Router file-based + TanStack Query + Zod/RHF + Tailwind + PWA instalável leve (`sw.js` ignora `/api/*` e nunca faz cache de PII), servido pelo próprio FastAPI na VPS via `CADASTRO_WEB_DIST`. |
| Links cadastro × painel | Mesmo domínio na VPS com dois links diretos: `/cadastro` (formulário de solicitação com Google Auth `@prefeitura.rio`) e `/painel` (ou `/`, painel administrativo e gestão com login por e-mail e senha sem botão Google). |
| Backend | FastAPI + SQLite (WAL, 1 worker) na VPS atrás de Cloudflare Tunnel / Caddy TLS, servindo a SPA na raiz e a API em `/api/*` na mesma origem (zero CORS entre front e API). |
| Auth | Google Identity Services (One Tap) com verificação de ID token (`google-auth`) e restrição `@prefeitura.rio` no backend + sessões opacas (hash SHA-256 no SQLite). Nenhum segredo ou API key estática no bundle do front. |
| Banco | SQLite WAL é a fonte oficial (sem espelhamento em Google Sheets); migrações versionadas com checksum SHA-256, views read-only, exportação CSV/JSON com RBAC e backup automático criptografado (`age` + `rclone`). |
| E-mails | Fila persistente `request_completion_mail` processada em background com envio via **Ponte Google Apps Script sobre HTTPS** (`CADASTRO_MAIL_WEBHOOK_*`, assinatura HMAC-SHA256) ou SMTP com STARTTLS/SSL. |
| CI/CD | GitHub Actions com deploy 100% VPS via SSH restrito (`cadastro-deploy`) e smoke test automático das rotas `/api/*`, `/cadastro`, `/painel` e PWA. |
