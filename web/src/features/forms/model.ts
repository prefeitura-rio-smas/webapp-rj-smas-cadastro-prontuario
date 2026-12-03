export const questionTypes = {
  text: 'Texto curto', paragraph: 'Texto longo', number: 'Número', date: 'Data',
  single: 'Escolha única', multiple: 'Seleção múltipla', select: 'Lista suspensa',
};

export type Answer = string | number | string[] | null;

export interface Question {
  id: string;
  label: string;
  description: string;
  type: keyof typeof questionTypes;
  required: boolean;
  options: string[];
}

export const accountTypes = [
  'Nível médio',
  'Nível superior',
  'Gestor local',
  'Gestor Local / Prof. Nível Superior',
  'Acesso Personalizado',
] as const;

export interface PublishedForm {
  id: number | null;
  model: 'current' | 'smas';
  questions: Question[];
  hidden_fields?: string[];
  choices: Record<string, string[]>;
  account_types?: string[];
  consent: string | null;
}

export const hasOptions = (type: Question['type']) => ['single', 'multiple', 'select'].includes(type);

export const smasFields = [
  { key: 'data_nascimento', label: 'Data de nascimento', required: true, type: 'date' },
  { key: 'matricula', label: 'Matrícula', required: false },
  { key: 'cargo', label: 'Cargo', required: true },
  { key: 'telefone', label: 'Telefone', required: true, type: 'tel' },
  { key: 'sexo_biologico', label: 'Sexo biológico', required: true },
  { key: 'identidade_genero', label: 'Identidade de gênero', required: true },
  { key: 'cbo', label: 'CBO', required: false, description: 'Classificação Brasileira de Ocupações' },
  { key: 'inscricao_orgao_classe', label: 'Inscrição no órgão de classe', required: false,
    description: 'Número do registro profissional (profissionais de nível superior)' },
  { key: 'responsavel_preenchimento', label: 'Responsável pelo preenchimento', required: true },
  { key: 'nome_responsavel_preenchimento', label: 'Nome do responsável pelo preenchimento', required: true },
] as const;


export const optionalFieldLabels: Record<string, string> = {
  nome_social: 'Nome social',
  cpf: 'CPF',
  matricula: 'Matrícula',
  cbo: 'CBO',
  inscricao_orgao_classe: 'Inscrição no órgão de classe',
};

export function optionalFields(model: PublishedForm['model']) {
  return model === 'smas'
    ? ['nome_social', 'matricula', 'cbo', 'inscricao_orgao_classe']
    : ['nome_social', 'cpf'];
}
