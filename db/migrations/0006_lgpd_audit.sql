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
