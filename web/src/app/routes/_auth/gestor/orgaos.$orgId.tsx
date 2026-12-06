import { Link, createFileRoute } from '@tanstack/react-router';
import { useMemo } from 'react';

import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-provider';
import { resolvePanelMe, resolvePanelToken } from '@/features/auth/panel-access';
import { useRequests, useRequestStatusActions } from '@/features/requests/api/queries';
import { RequestsPanel } from '@/features/requests/components/requests-panel';

export const Route = createFileRoute('/_auth/gestor/orgaos/$orgId')({
  component: GestorOrgDetailPage,
});

function GestorOrgDetailPage() {
  const { orgId: rawOrgId } = Route.useParams();
  const orgId = Number(rawOrgId);
  const { token, me } = useAuth();
  const panelMe = resolvePanelMe(me);
  const panelToken = resolvePanelToken(me, token);
  const org = panelMe.orgs.find((item) => item.id === orgId);
  const isOrgAdmin = panelMe.perfil === 'admin_orgao';
  const requests = useRequests(panelToken);
  const actions = useRequestStatusActions(panelToken);

  const orgRequests = useMemo(
    () => requests.data?.filter((request) => request.org_id === orgId),
    [requests.data, orgId],
  );

  if (!org && panelMe.role !== 'admin') {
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
