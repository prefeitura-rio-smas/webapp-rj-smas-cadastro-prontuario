import type { RequestStatus } from '@/types/api';

export const statusLabels: Record<RequestStatus, string> = {
  PENDENTE: 'Pendente',
  EM_ANDAMENTO: 'Em andamento',
  FEITO: 'Feito',
  JA_EXISTENTE: 'Já existente',
  CANCELADO: 'Cancelado',
};
