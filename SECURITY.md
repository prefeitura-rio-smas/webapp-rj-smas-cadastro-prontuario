# Segurança

- **Autenticação separada por contexto:**
  - `/cadastro` e `/painel`: Google Identity Services com validação do ID token no backend. O domínio institucional e as exceções de e-mail são controlados no servidor.
  - O painel exige autorização da conta. O SQLite guarda apenas o hash SHA-256 das sessões, que expiram e são revogadas quando a conta é desativada.
- **RBAC no backend:** toda consulta, alteração e exportação de solicitações é escopada por órgão/perfil na API; a UI não é barreira de segurança.
- **Proteção de dados pessoais:** as respostas da API usam `Cache-Control: no-store`. O painel exporta a seleção exibida e a API aplica as permissões do usuário. CSV neutraliza fórmulas e a auditoria registra as exportações. A anonimização limpa a ficha, as respostas extras, os destinatários e os dados pessoais dos eventos anteriores da solicitação.
- **Backups locais:** as cópias periódicas e pré-deploy exigem criptografia age. A equipe guarda a chave privada de restauração no cofre.
- **Segredos nunca versionados:** variáveis de ambiente e credenciais do túnel ficam em `/etc/cadastro/` na VPS (`0600`/`0640`).
- **CI/CD:** Gitleaks, Dependabot, CodeQL e deploy restrito via `sudo /usr/local/bin/cadastro-deploy`.
- **Vulnerabilidades:** abra issue privada ou contate o mantenedor (`@LeonePCRJ`).
