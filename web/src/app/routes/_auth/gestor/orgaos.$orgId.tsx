import { Link, createFileRoute } from '@tanstack/react-router';
import { useMemo } from 'react';

import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-provider';
import { useRequests, useRequestStatusActions } from '@/features/requests/api/queries';
import { RequestsPanel } from '@/features/requests/components/requests-panel';

export const Route = createFileRoute('/_auth/gestor/orgaos/$orgId')({
  component: GestorOrgDetailPage,
});

function GestorOrgDetailPage() {
  const { orgId: rawOrgId } = Route.useParams();
  const orgId = Number(rawOrgId);
  const { token, me } = useAuth();
  const org = me?.orgs.find((item) => item.id === orgId);
  const isOrgAdmin = me?.perfil === 'admin_orgao';
  const requests = useRequests(token);
  const actions = useRequestStatusActions(token);

  const orgRequests = useMemo(
    () => requests.data?.filter((request) => request.org_id === orgId),
    [requests.data, orgId],
  );

  if (!org && me?.role !== 'admin') {
    return (
      <Card>
        <CardContent className="text-sm text-muted">
          Você não é gestor deste órgão.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <Link to={isOrgAdmin ? '/admin' : '/gestor'} className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-brand underline">
        {isOrgAdmin ? 'Voltar aos órgãos' : 'Voltar aos meus órgãos'}
      </Link>
      <RequestsPanel
        {...actions}
        key={orgId}
        title={org?.nome ?? `Órgão #${orgId}`}
        listTitle="Solicitações do órgão"
        requests={orgRequests}
        loading={requests.isLoading}
        error={requests.error}
        showOrg={false}
        summary="compact"
        emptyMessage="Nenhuma solicitação deste órgão."
      />
    </div>
  );
}
