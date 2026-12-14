ALTER TABLE users ADD COLUMN painel_autorizado INTEGER NOT NULL DEFAULT 0 CHECK (painel_autorizado IN (0, 1));

-- Preserva as autorizações concedidas quando o Master definia uma senha.
UPDATE users SET painel_autorizado = 1 WHERE password_hash IS NOT NULL;

-- As sessões antigas não identificam o método de entrada.
DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE password_hash IS NOT NULL);
