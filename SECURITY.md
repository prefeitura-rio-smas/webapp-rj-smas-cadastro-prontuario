# Segurança

- **Autenticação separada por contexto:**
  - `/cadastro`: Google Identity Services restrito a `@prefeitura.rio` (validação de ID token com chaves públicas do Google no backend).
  - `/painel`: e-mail e senha com hash `scrypt` + salt aleatório; sessões opacas guardadas apenas como hash SHA-256 com TTL e revogação imediata ao desativar conta ou redefinir senha.
- **RBAC no backend:** toda consulta, alteração e exportação de solicitações é escopada por órgão/perfil na API; a UI não é barreira de segurança.
- **Proteção de PII (LGPD):** erros de validação não ecoam dados pessoais, respostas da API usam `Cache-Control: no-store`, exportações CSV neutralizam *Formula/CSV Injection* e ficam registradas em `export_audit_logs`, e o Master pode anonimizar PII via `POST /api/requests/{id}/anonymize`.
- **Segredos nunca versionados:** variáveis de ambiente e credenciais do túnel ficam em `/etc/cadastro/` na VPS (`0600`/`0640`).
- **CI/CD:** Gitleaks, Dependabot, CodeQL e deploy restrito via `sudo /usr/local/bin/cadastro-deploy`.
- **Vulnerabilidades:** abra issue privada ou contate o mantenedor (`@LeonePCRJ`).
