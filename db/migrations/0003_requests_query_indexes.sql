-- Índices compostos para listagem, filtros por órgão/status e exportação acima de 1.000 cadastros.

CREATE INDEX IF NOT EXISTS idx_requests_created_order
  ON requests(created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_requests_org_created_order
  ON requests(org_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_requests_status_created_order
  ON requests(status, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_requests_org_status_created_order
  ON requests(org_id, status, created_at DESC, id DESC);
