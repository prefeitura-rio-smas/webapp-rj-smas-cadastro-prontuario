-- Fila persistente de e-mails de boas-vindas para novos usuários do painel.
CREATE TABLE IF NOT EXISTS user_welcome_mail (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient TEXT NOT NULL,
  nome TEXT,
  perfil TEXT NOT NULL,
  org_nome TEXT,
  uses_cpf_temp_password INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'accepted', 'review')),
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at INTEGER NOT NULL DEFAULT 0,
  claimed_at INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_user_welcome_mail_pending ON user_welcome_mail(status, available_at);
