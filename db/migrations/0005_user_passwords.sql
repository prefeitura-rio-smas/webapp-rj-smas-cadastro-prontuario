-- Suporte a senha criptografada (scrypt) para login com e-mail e senha no painel.
ALTER TABLE users ADD COLUMN password_hash TEXT;
