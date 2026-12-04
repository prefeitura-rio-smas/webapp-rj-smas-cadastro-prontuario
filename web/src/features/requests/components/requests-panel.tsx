import { Search, X } from 'lucide-react';
import { useId, useMemo, useState, type ComponentProps, type ReactNode } from 'react';

import { PageHeading } from '@/components/page-heading';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { matchesRequestType, readRequestTypeFilter, type RequestTypeFilter } from '@/features/requests/request-type';
import { cn } from '@/lib/utils';
import type { RequestStatus } from '@/types/api';
import { RequestsTable } from './requests-table';

type RequestFilter = 'ALL' | RequestStatus;

const statusFilters = [
  ['ALL', 'Todos os status'],
  ['PENDENTE', 'Pendentes'],
  ['EM_ANDAMENTO', 'Em andamento'],
  ['FEITO', 'Concluídas'],
  ['JA_EXISTENTE', 'Já existentes'],
  ['CANCELADO', 'Canceladas'],
] as const;

const pendingCard = ['PENDENTE', 'Pendentes'] as const;
const totalCard = ['ALL', 'Total de solicitações'] as const;
const dashboardCards = [pendingCard, ['EM_ANDAMENTO', 'Em andamento'], ['FEITO', 'Concluídas'], totalCard] as const;
const compactCards = [pendingCard, totalCard];

type RequestsPanelProps = Omit<ComponentProps<typeof RequestsTable>, 'requests'> & {
  title: string;
  listTitle: string;
  requests?: ComponentProps<typeof RequestsTable>['requests'];
  loading: boolean;
  error: Error | null;
  summary?: 'compact' | 'dashboard';
  typeFilter?: {
    value?: RequestTypeFilter;
    onChange: (value: RequestTypeFilter | undefined) => void;
  };
  orgFilter?: ReactNode;
  loadedLimit?: number;
  children?: ReactNode;
};

export function RequestsPanel({
  title,
  listTitle,
  requests,
  loading,
  error,
  summary,
  typeFilter,
  orgFilter,
  loadedLimit,
  children,
  emptyMessage,
  ...tableProps
}: RequestsPanelProps) {
  const [statusFilter, setStatusFilter] = useState<RequestFilter>('ALL');
  const [requestQuery, setRequestQuery] = useState('');
  const typeSelectId = useId();
  const type = typeFilter?.value;

  const requestsByType = useMemo(
    () => type === undefined ? requests : requests?.filter((request) => matchesRequestType(request.tipo_solicitacao, type)),
    [requests, type],
  );

  const counts = useMemo(() => {
    if (!requestsByType) return undefined;
    const counts = { ALL: requestsByType.length, PENDENTE: 0, EM_ANDAMENTO: 0, FEITO: 0, JA_EXISTENTE: 0, CANCELADO: 0 };
    for (const request of requestsByType) counts[request.status]++;
    return counts;
  }, [requestsByType]);

  const filteredRequests = useMemo(() => {
    const normalized = requestQuery.trim().toLocaleLowerCase('pt-BR');
    return (requestsByType ?? []).filter((request) => {
      if (statusFilter !== 'ALL' && request.status !== statusFilter) return false;
      if (!normalized) return true;
      return [request.protocolo, request.nome_completo, request.email, request.unit_nome]
        .some((value) => value.toLocaleLowerCase('pt-BR').includes(normalized));
    });
  }, [requestsByType, statusFilter, requestQuery]);

  const cards = summary === 'dashboard' ? dashboardCards : compactCards;
  const noMatchesMessage = requests?.length === 0 ? emptyMessage
    : requestsByType?.length === 0 ? 'Nenhuma solicitação deste tipo no recorte atual.'
      : 'Nenhuma solicitação encontrada para o filtro atual.';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5">
        <PageHeading title={title} />

        {(orgFilter || typeFilter) && (
          <div className="grid gap-3 sm:grid-cols-2">
            {orgFilter}
            {typeFilter && (
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor={typeSelectId}>Tipo de solicitação</Label>
                <Select id={typeSelectId} value={type ?? ''}
                  onChange={(event) => typeFilter.onChange(readRequestTypeFilter(event.target.value))}>
                  <option value="">Todas</option>
                  <option value="cadastro">Cadastros</option>
                  <option value="alteracao">Alterações</option>
                </Select>
              </div>
            )}
          </div>
        )}

        {summary && (
          <div className={cn('grid gap-3', summary === 'dashboard' ? 'grid-cols-2 sm:grid-cols-4' : 'sm:grid-cols-2')}>
            {cards.map(([status, label]) => (
              <button
                key={status}
                type="button"
                aria-pressed={statusFilter === status}
                disabled={!counts}
                onClick={() => setStatusFilter(status)}
                className={cn(
                  'flex min-w-0 flex-col justify-between rounded-lg border p-3 text-left transition-colors',
                  status === 'PENDENTE' && counts && counts.PENDENTE > 0
                    ? 'border-warning-line bg-warning-soft'
                    : 'border-line bg-surface-muted',
                  statusFilter === status && 'ring-2 ring-brand focus-visible:ring-offset-2',
                )}
              >
                <p className="text-xs font-medium text-muted">{label}</p>
                <p className="mt-1 text-2xl font-bold text-ink">{counts?.[status] ?? '—'}</p>
              </button>
            ))}
          </div>
        )}
        {loadedLimit !== undefined && (
          <p className="text-sm text-muted">Fila e indicadores consideram apenas os {loadedLimit} registros carregados mais recentes do perfil.</p>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{listTitle}</CardTitle>
          <CardDescription>Busque por protocolo, profissional, e-mail ou unidade.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full min-w-0 sm:w-auto sm:grow sm:basis-56">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle"
                aria-hidden="true"
              />
              <Input
                aria-label="Buscar solicitação"
                placeholder="Buscar solicitação…"
                value={requestQuery}
                onChange={(event) => setRequestQuery(event.target.value)}
                className="pl-9 pr-10"
              />
              {requestQuery ? (
                <button
                  type="button"
                  aria-label="Limpar busca"
                  onClick={() => setRequestQuery('')}
                  className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded text-subtle hover:bg-surface-muted hover:text-muted"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div role="group" aria-label="Filtrar por status" className="flex flex-wrap items-center gap-1 rounded-lg bg-surface-muted p-1 text-xs">
              {statusFilters.map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={statusFilter === key}
                  onClick={() => setStatusFilter(key)}
                  className={cn(
                    'min-h-10 rounded-md px-2.5 font-medium transition-colors',
                    statusFilter === key
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-muted hover:text-ink',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {loading && <Spinner />}
          {error && <p role="alert" className="text-sm text-error">Falha ao carregar: {error.message}</p>}
          {children}
          {requests && (
            <RequestsTable
              requests={filteredRequests}
              {...tableProps}
              emptyMessage={noMatchesMessage}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
