import type { Answer } from '@/features/forms/model';

export type Role = 'admin' | 'gestor' | 'preenchedor';
export type DbRole = 'admin' | 'preenchedor';
export type Profile = 'master' | 'admin_orgao' | 'gestor' | 'preenchedor';

export type RequestStatus =
  | 'PENDENTE'
  | 'EM_ANDAMENTO'
  | 'FEITO'
  | 'JA_EXISTENTE'
  | 'CANCELADO';

export interface Org {
  id: number;
  slug: string;
  nome: string;
  sigla: string | null;
  ativo: boolean;
}

export interface OrgMembership {
  id: number;
  slug: string;
  nome: string;
  papel: 'gestor' | 'admin_orgao';
}

export interface Me {
  email: string;
  nome: string | null;
  role: Role;
  perfil?: Profile;
  orgaos_administrados?: OrgMembership[];
  pode_solicitar_para_qualquer_orgao?: boolean;
  must_change_password?: boolean;
  onboarding_completed?: boolean;
  orgs: OrgMembership[];
}

export interface Unit {
  id: number;
  org_id: number;
  nome: string;
  ativo: boolean;
  ordem: number;
}

export interface ProfessionalType {
  id: number;
  org_id: number;
  nome: string;
  ativo: boolean;
  ordem: number;
}

export interface Gestor {
  user_id: number;
  email: string;
  nome: string | null;
  ativo: boolean;
}

export interface OrgDetail {
  org: Org;
  gestores: Gestor[];
  units: Unit[];
  professional_types: ProfessionalType[];
}

export interface AdminUser {
  id: number;
  email: string;
  nome: string | null;
  role: DbRole;
  ativo: boolean;
  tem_senha?: boolean;
  must_change_password?: boolean;
  orgs: OrgMembership[];
  perfil: Profile;
  orgaos_administrados: OrgMembership[];
}

export interface RequestEvent {
  id: number;
  tipo: string;
  actor_email: string | null;
  origem: string;
  antes: string | null;
  depois: string | null;
  created_at: string;
}

export interface AuditEventRecord {
  id: number;
  request_id: number;
  protocolo: string;
  org_nome: string;
  tipo: string;
  actor_email: string | null;
  origem: string;
  antes: string | null;
  depois: string | null;
  created_at: string;
}

export interface ExportAuditRecord {
  id: number;
  actor_email: string;
  export_format: 'csv' | 'json';
  org_id: number | null;
  status_filter: string | null;
  since_filter: string | null;
  until_filter: string | null;
  record_count: number;
  created_at: string;
}

export interface DbStatusSummary {
  engine: string;
  schema_version: string | null;
  db_size_bytes: number;
  wal_size_bytes: number;
  orgs_ativas: number;
  requests_total: number;
  mail_queue: Record<string, number>;
}

export interface RequestRecord {
  pode_concluir?: boolean;
  pode_cancelar?: boolean;
  notificacao_conclusao?: 'pendente' | 'aceita' | 'verificar' | null;
  obs?: string | null;
  respostas_extras?: { label: string; value: Answer }[];
  declaracao_consentimento?: boolean;
  sexo_biologico?: string | null;
  identidade_genero?: string | null;
  responsavel_preenchimento?: string | null;
  nome_responsavel_preenchimento?: string | null;
  id: number;
  protocolo: string;
  org_id: number;
  org_nome: string;
  unit_id: number;
  unit_nome: string;
  professional_type_id: number;
  professional_type_nome: string;
  tipo_conta?: string | null;
  tipo_solicitacao: string | null;
  nome_completo: string;
  nome_social: string | null;
  email: string;
  cpf: string | null;
  data_nascimento?: string | null;
  matricula?: string | null;
  cargo?: string | null;
  funcao_efetiva?: string | null;
  telefone?: string | null;
  cbo?: string | null;
  inscricao_orgao_classe?: string | null;
  status: RequestStatus;
  email_enviado: string | null;
  feito_por: string | null;
  created_by_email: string;
  created_at: string;
  updated_at: string;
}

export interface RequestCreate {
  form_version_id?: number;
  respostas_extras?: Record<string, Answer>;
  org_id: number;
  unit_id: number;
  professional_type_id: number;
  tipo_conta?: string;
  nome_completo: string;
  nome_social?: string;
  email: string;
  cpf?: string;
  data_nascimento?: string;
  matricula?: string;
  cargo?: string;
  funcao_efetiva?: string;
  telefone?: string;
  cbo?: string;
  inscricao_orgao_classe?: string;
  sexo_biologico?: string;
  identidade_genero?: string;
  tipo_solicitacao?: string;
  responsavel_unidade_nome?: string;
  responsavel_email?: string;
  responsavel_preenchimento?: string;
  nome_responsavel_preenchimento?: string;
  email_institucional_responsavel?: string;
  declaracao_consentimento?: boolean;
  obs?: string;
}
