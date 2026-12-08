# Web — Cadastro Prontuário Social

React 19 + Vite + TypeScript + TanStack Router (file-based) + TanStack Query + Zod/RHF + Tailwind + PWA,
organizado por features (Bulletproof React).

```bash
npm install
cp .env.example .env.local
npm run dev
npm run lint && npm run typecheck && npm run build && npm test
```

## Hospedagem na VPS (padrão)

O build padrão (`npm run build`, saída em `dist/`) é compilado no deploy da VPS com
`VITE_API_URL=/api` e servido pelo próprio FastAPI (`CADASTRO_WEB_DIST`), expondo dois links no
mesmo domínio (ex.: `https://smas.enzostana.space`):

- **Cadastro:** `/cadastro` (e acompanhamento em `/minhas-solicitacoes`)
- **Painel:** `/painel` (ou `/`, com `/admin/*` e `/gestor/*`)

## Modos de build opcionais

| Build | Comando | Saída | Rotas servidas |
|---|---|---|---|
| Padrão (VPS / dev / testes) | `npm run dev` / `npm run build` | `dist/` | todas (`/cadastro`, `/painel`, `/`, `/admin/*`, `/gestor/*`) |
| Cadastro isolado | `npm run build:cadastro` | `dist-cadastro/` | `/cadastro`, `/minhas-solicitacoes` |
| Painel isolado | `npm run build:admin` | `dist-admin/` | `/`, `/painel`, `/admin/*`, `/gestor/*` |

O login usa Google Identity Services (One Tap) restrito a `@prefeitura.rio`: a API troca o ID token
do Google por uma sessão opaca guardada como hash SHA-256 no SQLite e é chamada via
`Authorization: Bearer` (nenhum segredo é embutido no bundle).
