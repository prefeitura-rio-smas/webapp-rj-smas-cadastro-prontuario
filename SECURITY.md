# Segurança

- Login restrito a contas Google `@prefeitura.rio` (Firebase Auth + verificação de domínio no
  backend).
- Toda query de solicitação é escopada por órgão/perfil; a UI não é a barreira de segurança.
- PII (CPF, nascimento, telefones, e-mails) não vai para logs; planilhas são por órgão.
- Segredos nunca versionados: token OAuth de Sheets/Drive e variáveis de ambiente ficam no VPS
  (600). A config web do Firebase é pública.
- CI com Gitleaks; Dependabot; branch protection e environments a configurar no GitHub (F1/F6).
- Vulnerabilidades: abra issue privada ou contate o mantenedor (`@LeonePCRJ`).
