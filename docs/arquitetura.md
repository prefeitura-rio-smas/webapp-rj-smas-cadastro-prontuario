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
        │ HTTPS
        ▼
Firebase Hosting — dois sites independentes (mesmo código `web/`, modos de build distintos)
   ├── Cadastro: `cadastro-prontuariosocial[-staging].web.app` (formulário + minhas solicitações)
   └── Painel:   `cadastro-prontuariosocial-admin[-staging].web.app` (administração e gestão)
         │ fetch(VITE_API_URL) · Authorization: Bearer + CORS restrito
         ▼
VPS — Cloudflare Tunnel / Caddy TLS (`api-cadastro-pcps.enzostana.space`)
   └── FastAPI (API pura, 1 worker, systemd)
        ├── RBAC por órgão em toda query e exportação CSV/JSON
        ├── SQLite WAL + migrações versionadas (`db/migrations/`) + views read-only
        ├── Worker `request_completion_mail` → Ponte Google Apps Script (HTTPS) ou SMTP
        └── Backup agendado a cada 6h (`sqlite3.backup()` + `age` + `rclone`)
```

## Decisões

| Tema | Decisão |
|---|---|
| Frontend | React 19 + Vite + TypeScript + TanStack Router file-based + TanStack Query + Zod/RHF + Tailwind + PWA instalável leve (`sw.js` ignora chamadas cross-origin da API e nunca faz cache de PII), hospedado no **Firebase Hosting**. |
| Separação cadastro × painel | Dois sites no Firebase Hosting gerados do mesmo código com `vite build --mode cadastro` / `--mode admin` (rotas fora do site são redirecionadas; sem atalhos do painel no cadastro). A API é única e aplica RBAC por rota; o acesso aberto ao painel só existe fora de produção. |
| Backend | FastAPI + SQLite (WAL, 1 worker) na VPS atrás de subdomínio HTTPS dedicado (`api-cadastro-pcps.enzostana.space` em staging), com CORS estrito para as origens do Firebase e sem servir estáticos. |
| Auth | Google Identity Services (One Tap) com verificação de ID token (`google-auth`) e restrição `@prefeitura.rio` no backend + sessões opacas (hash SHA-256 no SQLite). Nenhum segredo ou API key estática no bundle do front. |
| Banco | SQLite WAL é a fonte oficial (sem espelhamento em Google Sheets); migrações versionadas com checksum SHA-256, views read-only, exportação CSV/JSON com RBAC e backup automático criptografado (`age` + `rclone`). |
| E-mails | Fila persistente `request_completion_mail` processada em background com envio via **Ponte Google Apps Script sobre HTTPS** (`CADASTRO_MAIL_WEBHOOK_*`, assinatura HMAC-SHA256) ou SMTP com STARTTLS/SSL. |
| CI/CD | GitHub Actions com deploy dividido: **API na VPS** via SSH restrito (`cadastro-deploy`) e **Front no Firebase Hosting** via **Workload Identity Federation (WIF)** — sem `FIREBASE_TOKEN` nem chave JSON estática. |
