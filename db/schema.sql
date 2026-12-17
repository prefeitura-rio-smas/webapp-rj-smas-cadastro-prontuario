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

-- Revisoes historicas. Preserve os bytes entre marcadores para manter os checksums.
-- migration: 0001_sheet_sync_queue
-- Migra a fila sheet_sync para suportar claim atômico, backoff e status intermediários.

CREATE TABLE sheet_sync_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  org_id INTEGER NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
  request_id INTEGER REFERENCES requests(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sending', 'done', 'error', 'skipped')),
  attempts INTEGER NOT NULL DEFAULT 0,
  available_at INTEGER NOT NULL DEFAULT 0,
  claimed_at INTEGER,
  last_error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO sheet_sync_new (
  id, org_id, request_id, action, status, attempts, last_error, created_at, updated_at
)
SELECT
  id, org_id, request_id, action, status, attempts, last_error, created_at, updated_at
FROM sheet_sync;

DROP TABLE sheet_sync;
ALTER TABLE sheet_sync_new RENAME TO sheet_sync;

CREATE INDEX IF NOT EXISTS idx_sheet_sync_status ON sheet_sync(status);
CREATE INDEX IF NOT EXISTS idx_sheet_sync_queue ON sheet_sync(status, available_at, id);
CREATE INDEX IF NOT EXISTS idx_sheet_sync_org ON sheet_sync(org_id, status);
-- migration: 0002_readonly_views
-- Views somente leitura para consulta operacional, gerencial (sem PII) e resumo por órgão.

DROP VIEW IF EXISTS v_requests_consulta;
CREATE VIEW v_requests_consulta AS
SELECT
  r.id,
  r.protocolo,
  r.status,
  r.created_at,
  r.updated_at,
  r.carimbo_data_hora,
  r.org_id,
  o.slug AS org_slug,
  o.nome AS org_nome,
  o.sigla AS org_sigla,
  r.unit_id,
  u.nome AS unit_nome,
  r.professional_type_id,
  p.nome AS professional_type_nome,
  r.tipo_conta,
  r.tipo_solicitacao,
  r.nome_completo,
  r.nome_social,
  r.email,
  r.cpf,
  r.data_nascimento,
  r.matricula,
  r.cargo,
  r.funcao_efetiva,
  r.telefone,
  r.cbo,
  r.inscricao_orgao_classe,
  r.sexo_biologico,
  r.identidade_genero,
  r.responsavel_unidade_nome,
  r.responsavel_email,
  r.responsavel_preenchimento,
  r.nome_responsavel_preenchimento,
  r.email_institucional_responsavel,
  r.declaracao_consentimento,
  r.obs,
  r.feito_por,
  r.email_enviado,
  r.created_by_email,
  a.version_id AS form_version_id,
  a.answers AS form_answers,
  v.questions AS form_questions,
  (
    SELECT CASE MAX(CASE m.status WHEN 'review' THEN 3 WHEN 'accepted' THEN 1 ELSE 2 END)
      WHEN 3 THEN 'verificar'
      WHEN 2 THEN 'pendente'
      WHEN 1 THEN 'aceita'
    END
    FROM request_completion_mail m
    WHERE m.request_id = r.id
  ) AS notificacao_conclusao,
  (
    SELECT COUNT(*)
    FROM request_events e
    WHERE e.request_id = r.id
  ) AS total_eventos
FROM requests r
JOIN orgs o ON o.id = r.org_id
JOIN units u ON u.id = r.unit_id
JOIN professional_types p ON p.id = r.professional_type_id
LEFT JOIN request_form_answers a ON a.request_id = r.id
LEFT JOIN form_versions v ON v.id = a.version_id;

DROP VIEW IF EXISTS v_requests_consulta_sem_pii;
CREATE VIEW v_requests_consulta_sem_pii AS
SELECT
  id,
  protocolo,
  status,
  created_at,
  updated_at,
  org_id,
  org_slug,
  org_nome,
  org_sigla,
  unit_id,
  unit_nome,
  professional_type_id,
  professional_type_nome,
  tipo_conta,
  tipo_solicitacao,
  cargo,
  funcao_efetiva,
  cbo,
  feito_por,
  notificacao_conclusao,
  total_eventos
FROM v_requests_consulta;

DROP VIEW IF EXISTS v_org_summary;
CREATE VIEW v_org_summary AS
SELECT
  o.id AS org_id,
  o.slug AS org_slug,
  o.nome AS org_nome,
  o.sigla AS org_sigla,
  o.ativo AS org_ativo,
  COUNT(r.id) AS total_solicitacoes,
  SUM(CASE WHEN r.status = 'PENDENTE' THEN 1 ELSE 0 END) AS pendentes,
  SUM(CASE WHEN r.status = 'EM_ANDAMENTO' THEN 1 ELSE 0 END) AS em_andamento,
  SUM(CASE WHEN r.status = 'FEITO' THEN 1 ELSE 0 END) AS feitas,
  SUM(CASE WHEN r.status = 'JA_EXISTENTE' THEN 1 ELSE 0 END) AS ja_existentes,
  SUM(CASE WHEN r.status = 'CANCELADO' THEN 1 ELSE 0 END) AS canceladas,
  MAX(r.created_at) AS ultima_solicitacao_em
FROM orgs o
LEFT JOIN requests r ON r.org_id = o.id
GROUP BY o.id, o.slug, o.nome, o.sigla, o.ativo;
-- migration: 0003_requests_query_indexes
-- Índices compostos para listagem, filtros por órgão/status e exportação acima de 1.000 cadastros.

CREATE INDEX IF NOT EXISTS idx_requests_created_order
  ON requests(created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_requests_org_created_order
  ON requests(org_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_requests_status_created_order
  ON requests(status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_requests_org_status_created_order
  ON requests(org_id, status, created_at DESC, id DESC);
-- migration: 0004_drop_sheet_sync
-- Remove a fila legada de sincronização com Google Sheets.
-- Mantém 0001..0003 intactas para preservar a validação de checksum em bancos já migrados.

DROP TABLE IF EXISTS sheet_sync;
-- migration: 0005_user_passwords
-- Suporte a senha criptografada (scrypt) para login com e-mail e senha no painel.
ALTER TABLE users ADD COLUMN password_hash TEXT;
-- migration: 0006_lgpd_audit
-- Trilha de auditoria LGPD para exportações de solicitações (CSV/JSON).
CREATE TABLE IF NOT EXISTS export_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_email TEXT NOT NULL,
  export_format TEXT NOT NULL CHECK (export_format IN ('csv', 'json')),
  org_id INTEGER,
  status_filter TEXT,
  since_filter TEXT,
  until_filter TEXT,
  record_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_export_audit_created ON export_audit_logs(created_at DESC);
-- migration: 0007_first_access_and_tour
-- Suporte a CPF, troca obrigatória de senha no primeiro login e tour de boas-vindas.
ALTER TABLE users ADD COLUMN cpf TEXT;
ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 1;
-- migration: 0008_user_welcome_mail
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
-- migration: 0009_panel_authorization
ALTER TABLE users ADD COLUMN painel_autorizado INTEGER NOT NULL DEFAULT 0 CHECK (painel_autorizado IN (0, 1));

-- Preserva as autorizações concedidas quando o Master definia uma senha.
UPDATE users SET painel_autorizado = 1 WHERE password_hash IS NOT NULL;

-- As sessões antigas não identificam o método de entrada.
DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE password_hash IS NOT NULL);
-- migration: 0010_corrige_sigla_semesqv
UPDATE orgs
SET sigla = 'SEMESQV'
WHERE slug = 'semesqv' AND sigla = 'SMESQV';
