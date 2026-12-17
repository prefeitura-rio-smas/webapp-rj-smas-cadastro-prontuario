import { createFileRoute } from '@tanstack/react-router';
import { useMemo } from 'react';

import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { useAdminOrgs } from '@/features/admin/api/queries';
import { useAuth } from '@/features/auth/auth-provider';
import { REQUESTS_PAGE_LIMIT, useAnonymizeRequest, useRequests, useRequestStatusActions } from '@/features/requests/api/queries';
import { RequestsPanel } from '@/features/requests/components/requests-panel';
import { readRequestTypeFilter, type RequestTypeFilter } from '@/features/requests/request-type';
import type { RequestRecord } from '@/types/api';

export const Route = createFileRoute('/_auth/admin/solicitacoes')({
  validateSearch: (search: Record<string, unknown>): { orgId?: number; tipo?: RequestTypeFilter } => {
    const orgId = search.orgId;
    return {
      orgId: typeof orgId === 'number' && Number.isSafeInteger(orgId) && orgId > 0 ? orgId : undefined,
      tipo: readRequestTypeFilter(search.tipo),
    };
  },
  component: AdminRequestsPage,
});

function AdminRequestsPage() {
  const { token, me } = useAuth();
  const { orgId, tipo } = Route.useSearch();
  const navigate = Route.useNavigate();
  const isMaster = me?.role === 'admin';
  const requests = useRequests(token);
  const orgs = useAdminOrgs(isMaster ? token : null);
  const actions = useRequestStatusActions(token);
  const anonymize = useAnonymizeRequest(token);
  const scopedRequests = useMemo(
    () => orgId === undefined ? requests.data : requests.data?.filter((request) => request.org_id === orgId),
    [requests.data, orgId],
  );
  const tableProps = {
    ...actions,
    canChangeStatus: (request: RequestRecord) => isMaster
      || Boolean(me?.orgaos_administrados?.some((org) => org.id === request.org_id)),
  };

  const orgNames = new Map<number, string>();
  for (const request of requests.data ?? []) orgNames.set(request.org_id, request.org_nome);
  for (const org of me?.orgs ?? []) orgNames.set(org.id, org.nome);
  for (const org of me?.orgaos_administrados ?? []) orgNames.set(org.id, org.nome);
  for (const org of orgs.data ?? []) orgNames.set(org.id, org.nome);
  if (orgId !== undefined && !orgNames.has(orgId)) orgNames.set(orgId, `Órgão #${orgId}`);
  const orgOptions = [...orgNames].sort(([, first], [, second]) => first.localeCompare(second, 'pt-BR'));

  return (
    <RequestsPanel
      title={orgId === undefined ? (isMaster ? 'Fila global de solicitações' : 'Solicitações') : `Solicitações de ${orgNames.get(orgId)}`}
      listTitle="Fila de solicitações"
      orgId={orgId}
      requests={scopedRequests}
      loading={requests.isLoading}
      error={requests.error}
      showOrg={orgId === undefined}
      emptyMessage={orgId === undefined ? 'Nenhuma solicitação.' : 'Nenhuma solicitação deste órgão.'}
      summary="dashboard"
      loadedLimit={(requests.data?.length ?? 0) >= REQUESTS_PAGE_LIMIT ? REQUESTS_PAGE_LIMIT : undefined}
      typeFilter={{
        value: tipo,
        onChange: (value) => void navigate({ search: (previous) => ({ ...previous, tipo: value }) }),
      }}
      orgFilter={(
        <div className="flex min-w-0 flex-col gap-1">
          <Label htmlFor="request-org-filter">Órgão</Label>
          <Select id="request-org-filter" value={orgId ?? ''} onChange={(event) => {
            const value = event.target.value;
            void navigate({ search: (previous) => ({ ...previous, orgId: value ? Number(value) : undefined }) });
          }}>
            <option value="">Todos os órgãos</option>
            {orgOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
        </div>
      )}
      {...tableProps}
      onAnonymize={isMaster ? (id) => anonymize.mutate(id) : undefined}
    >
      {anonymize.error && <p role="alert" className="text-sm text-error">{anonymize.error.message}</p>}
    </RequestsPanel>
  );
}
