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
