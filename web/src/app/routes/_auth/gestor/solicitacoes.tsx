import { createFileRoute } from '@tanstack/react-router';
import { useMemo } from 'react';

import { useAuth } from '@/features/auth/auth-provider';
import { useRequests, useRequestStatusActions } from '@/features/requests/api/queries';
import { RequestsPanel } from '@/features/requests/components/requests-panel';
import { readRequestTypeFilter, type RequestTypeFilter } from '@/features/requests/request-type';

export const Route = createFileRoute('/_auth/gestor/solicitacoes')({
  validateSearch: (search: Record<string, unknown>): { tipo?: RequestTypeFilter } => ({
    tipo: readRequestTypeFilter(search.tipo),
  }),
  component: GestorRequestsPage,
});

function GestorRequestsPage() {
  const { token, me } = useAuth();
  const { tipo } = Route.useSearch();
  const navigate = Route.useNavigate();
  const requests = useRequests(token);
  const actions = useRequestStatusActions(token);
  const orgRequests = useMemo(
    () => requests.data?.filter((request) => me?.role === 'admin' || me?.orgs.some((org) => org.id === request.org_id)),
    [requests.data, me],
  );

  return (
    <RequestsPanel
      {...actions}
      title="Solicitações dos meus órgãos"
      listTitle="Fila de solicitações"
      requests={orgRequests}
      loading={requests.isLoading}
      error={requests.error}
      typeFilter={{
        value: tipo,
        onChange: (value) => void navigate({ search: { tipo: value } }),
      }}
    />
  );
}
