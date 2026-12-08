import { AlertTriangle, ChevronDown } from 'lucide-react';
import { useCallback, useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { statusLabels } from '@/features/requests/status-labels';
import type { RequestRecord, RequestStatus } from '@/types/api';
import { RequestDetails } from './request-details';

const statuses: RequestStatus[] = [
  'PENDENTE', 'EM_ANDAMENTO', 'JA_EXISTENTE',
];

const notificationLabels = {
  pendente: 'E-mail pendente',
  aceita: 'E-mail aceito pelo SMTP',
  verificar: 'E-mail requer verificação',
};

interface RequestsTableProps {
  requests: RequestRecord[];
  token?: string | null;
  onStatusChange?: (requestId: number, status: RequestStatus, obs?: string) => void;
  canChangeStatus?: (request: RequestRecord) => boolean;
  showOrg?: boolean;
  emptyMessage?: string;
  updatingId?: number;
  statusError?: Error | null;
  tracking?: boolean;
  highlightProtocol?: string;
}

export function RequestsTable({
  requests,
  token,
  onStatusChange,
  canChangeStatus,
  showOrg = true,
  emptyMessage = 'Nenhuma solicitação.',
  updatingId,
  statusError,
  tracking = false,
  highlightProtocol,
}: RequestsTableProps) {
  const [{ expandedId, closingIds }, setDetails] = useState<{
    expandedId: number | null;
    closingIds: number[];
  }>({ expandedId: null, closingIds: [] });
  const finishClosing = useCallback((id: number) => {
    setDetails((state) => ({
      ...state,
      closingIds: state.closingIds.filter((closing) => closing !== id),
    }));
  }, []);

  function toggleDetails(id: number) {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setDetails((state) => {
      const expandedId = state.expandedId === id ? null : id;
      const closingIds = state.closingIds.filter((closing) => closing !== expandedId);
      if (state.expandedId !== null) closingIds.push(state.expandedId);
      return { expandedId, closingIds: reducedMotion ? [] : closingIds };
    });
  }
  const tableId = useId();

  if (requests.length === 0) {
    return <p className="rounded-lg border border-dashed border-line p-4 text-sm text-muted">{emptyMessage}</p>;
  }

  return (
    <>
    {statusError && <p role="alert" className="mb-3 rounded-lg bg-error-soft p-3 text-error">
      Não foi possível atualizar a solicitação. {statusError.message}
    </p>}
    <table role="table" aria-label="Solicitações" className="block w-full space-y-3 text-left text-sm lg:table lg:table-fixed">
      <thead role="rowgroup" className="sr-only text-xs font-semibold text-muted lg:not-sr-only lg:table-header-group">
        <tr role="row" className="border-b border-line">
          <th role="columnheader" scope="col" className="w-[17%] px-3 py-3">Protocolo</th>
          <th role="columnheader" scope="col" className="w-1/4 px-3 py-3">Profissional</th>
          <th role="columnheader" scope="col" className="w-1/5 px-3 py-3">{showOrg ? 'Órgão e unidade' : 'Unidade'}</th>
          <th role="columnheader" scope="col" className="w-[15%] px-3 py-3">Status</th>
          <th role="columnheader" scope="col" className="px-3 py-3">Ações</th>
        </tr>
      </thead>
      {requests.map((request) => {
        const expanded = expandedId === request.id;
        const showDetails = expanded || closingIds.includes(request.id);
        const detailsId = `${tableId}-${request.id}`;
        const detailsLabel = expanded ? 'Fechar detalhes' : 'Ver detalhes';
        const highlighted = highlightProtocol === request.protocolo;
        const open = request.status === 'PENDENTE' || request.status === 'EM_ANDAMENTO';
        const updating = updatingId !== undefined;

        return (
          <tbody key={request.id} role="rowgroup" className="block overflow-hidden rounded-xl border border-line lg:table-row-group lg:border-0 lg:border-b">
            <tr role="row" className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 p-3 sm:p-4 lg:table-row lg:p-0 ${highlighted ? 'bg-brand-soft' : 'bg-surface'}`}>
              <td role="cell" className="col-start-1 row-start-1 wrap-anywhere lg:px-3 lg:py-4">
                <span className="font-semibold text-brand">{request.protocolo}</span>
                {tracking && (
                  <p className="text-xs text-muted">{formatDate(request.created_at)}</p>
                )}
              </td>
              <td role="cell" className="col-span-2 row-start-2 wrap-anywhere lg:px-3 lg:py-4">
                <p className={`font-semibold text-ink ${request.status === 'CANCELADO' ? 'line-through' : ''}`}>{request.nome_completo}</p>
                <p className="text-xs text-muted">{request.email}</p>
                {!tracking && request.duplicidades && request.duplicidades.length > 0 && (
                  <p
                    title={request.duplicidades.map((item) => `${item.protocolo} (${statusLabels[item.status]})`).join(', ')}
                    className="mt-1 inline-flex items-center gap-1 rounded-full border border-warning-line bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning"
                  >
                    <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                    Possível duplicidade ({request.duplicidades.length})
                  </p>
                )}
              </td>
              <td role="cell" className="col-span-2 row-start-3 wrap-anywhere lg:px-3 lg:py-4">
                {showOrg && <p className="font-medium text-ink">{request.org_nome}</p>}
                <p className={showOrg ? 'text-xs text-muted' : undefined}>{request.unit_nome}</p>
              </td>
              <td role="cell" className="col-start-2 row-start-1 lg:px-3 lg:py-4">
                <StatusBadge status={request.status} />
                {!tracking && request.notificacao_conclusao && (
                  <p className="mt-1 text-xs text-muted">{notificationLabels[request.notificacao_conclusao]}</p>
                )}
              </td>
              <td role="cell" className="col-span-2 row-start-4 border-t border-line pt-2 lg:border-0 lg:px-3 lg:py-4">
                <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center lg:flex-col lg:items-start">
                  {open && onStatusChange && canChangeStatus?.(request) ? (
                    <Select
                      value={request.status}
                      disabled={updating}
                      aria-label={`Status de ${request.protocolo}`}
                      onChange={(event) => onStatusChange(request.id, event.target.value as RequestStatus)}
                    >
                      {statuses.map((status) => <option key={status} value={status}>{statusLabels[status]}</option>)}
                    </Select>
                  ) : null}
                  {open && !tracking && onStatusChange && request.pode_concluir && (
                    <Button size="sm" variant="outline" disabled={updating}
                      aria-label={`Marcar ${request.protocolo} como feita`}
                      onClick={() => onStatusChange(request.id, 'FEITO')}>
                      Marcar como feita
                    </Button>
                  )}
                  {open && onStatusChange && request.pode_cancelar && (
                    <Button size="sm" variant="ghost" className="text-error" disabled={updating}
                      aria-label={`Cancelar solicitação ${request.protocolo}`}
                      onClick={() => {
                        if (window.confirm(`Cancelar a solicitação ${request.protocolo}?`)) onStatusChange(request.id, 'CANCELADO');
                      }}>
                      Cancelar solicitação
                    </Button>
                  )}
                  {updatingId === request.id && <span role="status" className="text-xs text-muted">Atualizando status…</span>}
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full justify-between px-2 text-brand sm:w-auto"
                    aria-label={`${detailsLabel} de ${request.protocolo}`}
                    aria-expanded={expanded}
                    aria-controls={showDetails ? detailsId : undefined}
                    onClick={() => toggleDetails(request.id)}
                  >
                    {detailsLabel}
                    <ChevronDown aria-hidden="true" className={`size-4 shrink-0 motion-safe:transition-transform motion-safe:duration-200 ${expanded ? 'rotate-180' : ''}`} />
                  </Button>
                </div>
              </td>
            </tr>
            {showDetails && (
              <RequestDetails
                request={request}
                tracking={tracking}
                expanded={expanded}
                id={detailsId}
                onClose={finishClosing}
                token={token}
                canEditObs={Boolean(onStatusChange && canChangeStatus?.(request))}
                onSaveObs={onStatusChange}
              />
            )}
          </tbody>
        );
      })}
    </table>
    </>
  );
}

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
}
