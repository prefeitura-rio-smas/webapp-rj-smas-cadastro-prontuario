export const orgSections = [
  { id: 'unidades', label: 'Unidades', masterOnly: false },
  { id: 'profissoes', label: 'Tipos de profissional', masterOnly: false },
  { id: 'formulario', label: 'Formulário', masterOnly: false },
  { id: 'gestao', label: 'Equipe e órgão', masterOnly: true },
] as const;

export const orgSectionControl =
  'inline-flex min-h-11 max-w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm font-semibold transition-colors';

export const orgSectionIdle = 'border-control bg-surface text-ink hover:bg-surface-hover';
