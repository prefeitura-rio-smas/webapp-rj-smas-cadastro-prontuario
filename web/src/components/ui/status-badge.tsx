import type { RequestStatus } from '@/types/api';
import { cn } from '@/lib/utils';

const statusStyles: Record<RequestStatus, string> = {
  PENDENTE: 'bg-amber-100 text-amber-800',
  EM_ANDAMENTO: 'bg-sky-100 text-sky-800',
  FEITO: 'bg-emerald-100 text-emerald-800',
  JA_EXISTENTE: 'bg-slate-200 text-slate-700',
  CANCELADO: 'bg-red-100 text-red-800',
};

const statusLabels: Record<RequestStatus, string> = {
  PENDENTE: 'Pendente',
  EM_ANDAMENTO: 'Em andamento',
  FEITO: 'Feito',
  JA_EXISTENTE: 'Já existente',
  CANCELADO: 'Cancelado',
};

export function StatusBadge({ status, className }: { status: RequestStatus; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold',
        statusStyles[status],
        className,
      )}
    >
      {statusLabels[status]}
    </span>
  );
}
