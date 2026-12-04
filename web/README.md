# Web — Cadastro Prontuário Social

React + Vite + TypeScript + TanStack Router (file-based) + TanStack Query + Zod/RHF + Tailwind,
organizado por features (Bulletproof React).

```bash
npm install
cp .env.example .env.local
npm run dev
npm run lint && npm run build && npm run typecheck && npm test
```

O build gera `dist/`; o `firebase.json` publica `web/dist` com rewrite SPA. O login usa Google Identity (One Tap)
restrito a `@prefeitura.rio`: a API troca o token do Google por uma sessão guardada no SQLite e é chamada com `Authorization: Bearer <sessão>`.
