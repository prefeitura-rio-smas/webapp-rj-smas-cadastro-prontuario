# Arquitetura — Cadastro Prontuário Social

## Objetivo

Substituir o formulário único da SMAS (Google Forms + planilha + Apps Script) por uma plataforma
multi-órgão:

- cada órgão tem um **administrador de órgão** responsável por unidades e tipos de profissional;
- o gestor consulta e cria solicitações nos órgãos em que tem vínculo de gestão;
- o solicitante escolhe o órgão e vê apenas as listas daquele órgão;
- a base oficial é o **SQLite**; cada órgão tem uma **planilha Google espelho**, editável pelo
  gestor, para processar e enviar o e-mail manualmente;
- a SMAS continua no fluxo atual durante a fase de teste; a migração dos 460 registros fica para o
  fim (F7).

## Diagrama

```
Solicitante/Gestor/GDS (@prefeitura.rio)
        │ Firebase Auth Google (hd=prefeitura.rio)
        ▼
Firebase Hosting — web/ (React/Vite/TanStack Router)
        │ fetch + Bearer ID token
        ▼
FastAPI na VPS (Caddy/TLS)
   ├── verifica ID token do projeto Firebase (sem service account)
   ├── RBAC por órgão em toda query
   ├── SQLite (fonte oficial: original + eventos)
   └── fila sheet_sync → Apps Script/Sheets (F4; nesta fase só enfileira)
```

## Decisões

| Tema | Decisão |
|---|---|
| Frontend | React 19 + Vite + TypeScript + TanStack Router file-based + TanStack Query + Zod/RHF + Tailwind. Estrutura por features (Bulletproof), com `src/app` para router/providers. |
| Backend | FastAPI + SQLite (WAL, 1 worker), Pydantic, verificação de token no padrão SIGPAR (`verify_firebase_token`). |
| Auth | Firebase Auth Google com verificação de domínio no backend. Perfis do app: administrador master, administrador de órgão, gestor e preenchedor. |
| Banco | SQLite é a fonte oficial; guarda o original do formulário e cada alteração com autor/data/origem. |
| Planilhas | Uma por órgão, criada a partir do template da SMAS (dados limpos), editável pelo gestor, isolada por arquivo. O app faz append e lê de volta. O gestor compartilha com quem precisar. |
| E-mail | **Fora do MVP.** A SMAS continua no Apps Script atual; o gestor envia manualmente e marca `EMAIL_ENVIADO` na planilha. |
| Firebase | Projeto/site/Auth sob `leone.smtr@gmail.com` (única conta com acesso ao Firebase). Hosting/Auth no plano Spark. |
| Sheets/Drive | OAuth do `leone.abreu@prefeitura.rio` (conta do domínio), token 600 no VPS; sem service account e sem novo Apps Script nesta fase. |
| Custos | Sem Firestore/Functions/e-mail pago; VPS e GitHub público já existentes. |

## Contas

- **Firebase:** `leone.smtr@gmail.com` — projeto `cadastro-prontuario-smas` (a criar), sites
  `cadastro-prontuariosocial` e `cadastro-prontuariosocial-staging`.
- **Sheets/Drive:** `leone.abreu@prefeitura.rio` — cria as cópias do template e lê/escreve as
  planilhas dos órgãos; o gestor recebe o compartilhamento manualmente.
- **SMAS atual:** `gdados.smas@prefeitura.rio` — formulário, planilha e Apps Script intocados até a
  F7.

## Fases

| Fase | Entrega |
|---|---|
| F0 | Mapa pergunta↔coluna da SMAS; template da planilha; projeto/site Firebase; consentimento OAuth; org sintética. |
| F1 | Repo, frontend, API, SQLite, Auth, staging, CI. |
| F2 | Schema completo, RBAC, catálogo, solicitações, auditoria, fila de Sheets. |
| F3 | Formulário completo da SMAS, minhas solicitações, UI do gestor e do GDS. |
| F4 | Integração Sheets (copy/share/append/read-back), reconciliação, erros/retry. |
| F5 | Testes, segurança/PII, docs, validação em staging. |
| F6 | Produção para os primeiros órgãos reais. |
| F7 | Migração dos 460 da SMAS; eventual automação do e-mail. |
