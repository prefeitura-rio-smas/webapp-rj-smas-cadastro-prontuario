# Arquitetura — Cadastro Prontuário Social

## Objetivo

Substituir o formulário único da SMAS (Google Forms + planilha + Apps Script) por uma plataforma
multi-órgão:

- cada órgão tem **administradores de órgão** responsáveis por unidades, tipos de profissional e
  perguntas adicionais do formulário;
- o gestor consulta e atua nas solicitações dos órgãos em que tem vínculo;
- o solicitante escolhe o órgão e vê apenas as listas e o formulário publicado daquele órgão;
- a base oficial é o **SQLite**; ao concluir uma solicitação (`FEITO`), o sistema enfileira e envia
  automaticamente um e-mail HTML institucional pela ponte Google Apps Script (ou SMTP).

## Diagrama

```
Solicitante / Gestor / Admin (@prefeitura.rio)
        │ HTTPS (Cloudflare Tunnel / Caddy TLS)
        ▼
VPS — Serviço único FastAPI (`CADASTRO_WEB_DIST`)
   ├── /             Frontend React/Vite + PWA instalável (Cadastro PCSS)
   └── /api/*        API REST (Google Identity Services + sessões SQLite)
        ├── RBAC por órgão em toda query
        ├── SQLite WAL (fonte oficial: solicitações + eventos de auditoria)
        ├── worker request_completion_mail → Ponte Google Apps Script (HTTPS) ou SMTP
        └── fila sheet_sync (espelhamento futuro para planilhas)
```

## Decisões

| Tema | Decisão |
|---|---|
| Frontend | React 19 + Vite + TypeScript + TanStack Router file-based + TanStack Query + Zod/RHF + Tailwind + PWA instalável leve (`sw.js` sem cache de API/PII). |
| Backend | FastAPI + SQLite (WAL, 1 worker), Pydantic, servindo `/api/*` e o bundle `web/dist` na mesma origem quando `CADASTRO_WEB_DIST` está definido. |
| Auth | Google Identity Services (One Tap) com verificação de ID token (`google-auth`) e restrição `@prefeitura.rio` no backend + sessões opacas no SQLite. Perfis: master, administrador de órgão, gestor e preenchedor. |
| Banco | SQLite é a fonte oficial; guarda o original do formulário e cada alteração com autor/data/origem. |
| E-mails | Fila persistente `request_completion_mail` processada em background com envio via **Ponte Google Apps Script sobre HTTPS** (`CADASTRO_MAIL_WEBHOOK_*`, assinatura HMAC-SHA256) ou SMTP com STARTTLS/SSL. |
| Infraestrutura | **100% VPS** (`systemd` + `cadastro-deploy` com backup pré-deploy e rollback automático + Cloudflare Tunnel/Caddy) + GitHub Actions via SSH restrito. Sem Firebase. |
