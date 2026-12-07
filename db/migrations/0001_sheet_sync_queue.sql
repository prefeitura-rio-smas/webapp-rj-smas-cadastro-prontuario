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
