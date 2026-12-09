# Web — Cadastro Prontuário Social

React 19 + Vite + TypeScript + TanStack Router (file-based) + TanStack Query + Zod/RHF + Tailwind + PWA,
organizado por features (Bulletproof React).

```bash
npm install
cp .env.example .env.local
npm run dev
npm run lint && npm run typecheck && npm run build && npm test
```

## Hospedagem 100% VPS

O build único (`npm run build`, saída em `dist/`) é compilado no deploy da VPS com
`VITE_API_URL=/api` e servido pelo próprio FastAPI (`CADASTRO_WEB_DIST`), expondo todas as rotas no
mesmo domínio (ex.: `https://smas.enzostana.space`):

- **Cadastro:** `/cadastro` (e acompanhamento em `/minhas-solicitacoes`)
- **Painel:** `/painel` (ou `/`, com `/admin/*` e `/gestor/*`)

O login de `/cadastro` usa Google Identity Services (One Tap) restrito a `@prefeitura.rio` e o painel
usa e-mail e senha: a API emite uma sessão opaca guardada como hash SHA-256 no SQLite e é chamada via
`Authorization: Bearer` (nenhum segredo é embutido no bundle).
