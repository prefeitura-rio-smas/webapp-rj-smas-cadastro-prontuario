# Web — Cadastro Prontuário Social

React 19 + Vite + TypeScript + TanStack Router (file-based) + TanStack Query + Zod/RHF + Tailwind + PWA,
organizado por features (Bulletproof React).

```bash
npm install
cp .env.example .env.local
npm run dev
npm run lint && npm run typecheck && npm run build && npm test
```

## Hospedagem 100% VPS + Cloudflare Tunnel

O build único (`npm run build`, saída em `dist/`) é compilado no GitHub Actions com
`VITE_API_URL=/api`, empacotado com a API e servido na VPS pelo próprio FastAPI (`CADASTRO_WEB_DIST`)
atrás do Cloudflare Tunnel, expondo todas as rotas na mesma origem:

- **Cadastro:** `/cadastro` (e acompanhamento em `/minhas-solicitacoes`)
- **Painel:** `/painel` (ou `/`, com `/admin/*`)

O login de `/cadastro` usa Google Identity Services (One Tap) para contas `@prefeitura.rio`. No
painel, a entrada é pelo botão do Google com uma conta institucional ativa e autorizada pelo Master. A conta de `CADASTRO_BOOTSTRAP_ADMIN` recebe o perfil Master no
primeiro login verificado. A API emite uma sessão opaca cujo hash SHA-256 fica no SQLite e recebe o
token das chamadas autenticadas em `Authorization: Bearer`.
