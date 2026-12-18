# Contribuindo

- Branches: `main` (produção), `staging` (homologação) e `feat/*`/`fix/*`/`chore/*` para trabalho.
- PRs pequenos, com checks verdes (`web`, `api`, `deploy-lint` e `secrets`).
- Nunca commitar `.env`, tokens, dumps com CPF ou a config privada.
- Dados reais só em staging/produção após o gate da F5/F6; desenvolvimento usa `app.seed` (dados
  sintéticos).
- Mudanças de schema: atualizar `db/schema.sql` e os testes; migração versionada a partir da F2.
