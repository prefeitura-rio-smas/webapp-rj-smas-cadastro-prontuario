PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  nome TEXT,
  role TEXT NOT NULL DEFAULT 'preenchedor' CHECK (role IN ('admin', 'preenchedor')),
  ativo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  verified INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS orgs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  nome TEXT NOT NULL,
  sigla TEXT,
  ativo INTEGER NOT NULL DEFAULT 1,
  sheet_id TEXT,
  sheet_url TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS user_orgs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  papel TEXT NOT NULL DEFAULT 'gestor' CHECK (papel IN ('gestor')),
  ativo INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (user_id, org_id)
);

CREATE INDEX IF NOT EXISTS idx_user_orgs_org ON user_orgs(org_id);

CREATE TABLE IF NOT EXISTS units (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  ativo INTEGER NOT NULL DEFAULT 1,
  ordem INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (org_id, nome)
);

CREATE TABLE IF NOT EXISTS professional_types (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  ativo INTEGER NOT NULL DEFAULT 1,
  ordem INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (org_id, nome)
);

CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  protocolo TEXT UNIQUE,
  org_id INTEGER NOT NULL REFERENCES orgs(id),
  unit_id INTEGER NOT NULL REFERENCES units(id),
  professional_type_id INTEGER NOT NULL REFERENCES professional_types(id),
  tipo_conta TEXT,
  tipo_solicitacao TEXT,
  carimbo_data_hora TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  nome_completo TEXT NOT NULL,
  nome_social TEXT,
  email TEXT NOT NULL,
  cpf TEXT,
  data_nascimento TEXT,
  matricula TEXT,
  cargo TEXT,
  funcao_efetiva TEXT,
  telefone TEXT,
  cbo TEXT,
  inscricao_orgao_classe TEXT,
  sexo_biologico TEXT,
  identidade_genero TEXT,
  responsavel_unidade_nome TEXT,
  responsavel_email TEXT,
  responsavel_preenchimento TEXT,
  nome_responsavel_preenchimento TEXT,
  email_institucional_responsavel TEXT,
  declaracao_consentimento INTEGER NOT NULL DEFAULT 0,
  obs TEXT,
  status TEXT NOT NULL DEFAULT 'PENDENTE'
    CHECK (status IN ('PENDENTE', 'EM_ANDAMENTO', 'FEITO', 'JA_EXISTENTE', 'CANCELADO')),
  feito_por TEXT,
  email_enviado TEXT,
  created_by_email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_requests_org ON requests(org_id);
CREATE INDEX IF NOT EXISTS idx_requests_created_by ON requests(created_by_email);
CREATE INDEX IF NOT EXISTS idx_requests_status ON requests(status);

CREATE TABLE IF NOT EXISTS request_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,
  actor_email TEXT,
  origem TEXT NOT NULL DEFAULT 'api',
  antes TEXT,
  depois TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_request_events_request ON request_events(request_id);

CREATE TABLE IF NOT EXISTS request_completion_mail (
  request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  recipient TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'accepted', 'review')),
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at INTEGER NOT NULL DEFAULT 0,
  claimed_at INTEGER,
  PRIMARY KEY (request_id, recipient)
);

CREATE INDEX IF NOT EXISTS idx_completion_mail_queue ON request_completion_mail(status, available_at);

CREATE TABLE IF NOT EXISTS sheet_sync (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  request_id INTEGER REFERENCES requests(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'error')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_sheet_sync_status ON sheet_sync(status);

CREATE TABLE IF NOT EXISTS org_admins (
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (org_id, user_id)
);

CREATE TABLE IF NOT EXISTS form_versions (
  id INTEGER PRIMARY KEY,
  org_id INTEGER NOT NULL REFERENCES orgs(id),
  model TEXT NOT NULL CHECK (model IN ('current', 'smas')),
  questions TEXT NOT NULL,
  UNIQUE (org_id, id)
);

CREATE TABLE IF NOT EXISTS org_forms (
  org_id INTEGER PRIMARY KEY REFERENCES orgs(id),
  published_id INTEGER,
  draft TEXT NOT NULL DEFAULT '[]',
  FOREIGN KEY (org_id, published_id) REFERENCES form_versions(org_id, id)
);

CREATE TABLE IF NOT EXISTS request_form_answers (
  request_id INTEGER PRIMARY KEY REFERENCES requests(id) ON DELETE CASCADE,
  version_id INTEGER NOT NULL REFERENCES form_versions(id),
  answers TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS form_optional_drafts (
  org_id INTEGER PRIMARY KEY REFERENCES org_forms(org_id) ON DELETE CASCADE,
  hidden_fields TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS form_optional_versions (
  version_id INTEGER PRIMARY KEY REFERENCES form_versions(id) ON DELETE CASCADE,
  hidden_fields TEXT NOT NULL
);
