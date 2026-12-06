import { createFileRoute } from '@tanstack/react-router';
import { useMemo } from 'react';

import { useAuth } from '@/features/auth/auth-provider';
import { resolvePanelMe, resolvePanelToken } from '@/features/auth/panel-access';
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
  const panelMe = resolvePanelMe(me);
  const panelToken = resolvePanelToken(me, token);
  const { tipo } = Route.useSearch();
  const navigate = Route.useNavigate();
  const requests = useRequests(panelToken);
  const actions = useRequestStatusActions(panelToken);
  const orgRequests = useMemo(
    () => requests.data?.filter((request) => panelMe.role === 'admin' || panelMe.orgs.some((org) => org.id === request.org_id)),
    [requests.data, panelMe],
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
