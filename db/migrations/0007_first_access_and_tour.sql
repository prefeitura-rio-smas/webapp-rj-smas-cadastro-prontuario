-- Suporte a CPF, troca obrigatória de senha no primeiro login e tour de boas-vindas.
ALTER TABLE users ADD COLUMN cpf TEXT;
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 1;
