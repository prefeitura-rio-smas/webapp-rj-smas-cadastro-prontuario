# Web — Cadastro Prontuário Social

React 19 + Vite + TypeScript + TanStack Router (file-based) + TanStack Query + Zod/RHF + Tailwind + PWA,
organizado por features (Bulletproof React).

```bash
npm install
cp .env.example .env.local
npm run dev
npm run lint && npm run typecheck && npm run build && npm test
```

O build gera `dist/` (incluindo `manifest.webmanifest`, `sw.js`, `offline.html` e `icons/`), servido
diretamente na VPS pelo backend unificado (`CADASTRO_WEB_DIST`) com `VITE_API_URL=/api`. O login
usa Google Identity Services (One Tap) restrito a `@prefeitura.rio`: a API troca o token do Google
por uma sessão guardada no SQLite e é chamada com `Authorization: Bearer <sessão>`.
