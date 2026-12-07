# Web — Cadastro Prontuário Social

React 19 + Vite + TypeScript + TanStack Router (file-based) + TanStack Query + Zod/RHF + Tailwind + PWA,
organizado por features (Bulletproof React).

```bash
npm install
cp .env.example .env.local
npm run dev
npm run lint && npm run typecheck && npm run build && npm test
```

## Dois sites a partir do mesmo código

| Build | Comando | Saída | Rotas servidas |
|---|---|---|---|
| Cadastro (público) | `npm run build:cadastro` | `dist-cadastro/` | `/cadastro`, `/minhas-solicitacoes` (qualquer outra rota volta para `/cadastro`) |
| Painel de administração | `npm run build:admin` | `dist-admin/` | `/`, `/admin/*`, `/gestor/*` (`/cadastro` volta para `/`); defina `VITE_CADASTRO_URL` para o link "Nova solicitação" |
| Padrão (dev/testes) | `npm run dev` / `npm run build` | `dist/` | todas |

O modo vem do `--mode` do Vite (`src/config/app-mode.ts`); as rotas fora do site são redirecionadas
no `beforeLoad` da rota raiz e o painel não aparece no menu do site de cadastro.

O build gera `dist/` (incluindo `manifest.webmanifest`, `sw.js`, `offline.html` e `icons/`), publicado
no **Firebase Hosting** (`firebase.json` / `.firebaserc`) apontando via `VITE_API_URL` para a API na VPS
(ex.: `https://api-cadastro-pcps.enzostana.space` em staging). O login usa Google Identity Services
(One Tap) restrito a `@prefeitura.rio`: a API troca o ID token do Google por uma sessão opaca guardada
como hash SHA-256 no SQLite e é chamada via `Authorization: Bearer` (nenhum segredo é embutido no bundle).
