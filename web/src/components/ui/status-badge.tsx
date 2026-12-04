import { statusLabels } from '@/features/requests/status-labels';
import { cn } from '@/lib/utils';
import type { RequestStatus } from '@/types/api';

const statusStyles: Record<RequestStatus, string> = {
  PENDENTE: 'bg-warning-soft text-warning',
  EM_ANDAMENTO: 'bg-brand-soft text-brand',
  FEITO: 'bg-success-soft text-success',
  JA_EXISTENTE: 'bg-surface-hover text-muted',
  CANCELADO: 'bg-error-soft text-error',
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
