import { createFileRoute, Link, Navigate } from '@tanstack/react-router';

import { PageHeading } from '@/components/page-heading';
import { Card, CardContent } from '@/components/ui/card';
import { OrgCard, orgCardLink } from '@/features/admin/org-card';
import { useAuth } from '@/features/auth/auth-provider';
import { resolvePanelMe } from '@/features/auth/panel-access';

export const Route = createFileRoute('/_auth/gestor/')({
  component: GestorOrgsPage,
});

function GestorOrgsPage() {
  const { me } = useAuth();
  const panelMe = resolvePanelMe(me);
  const orgs = panelMe.orgs ?? [];

  if (panelMe.perfil === 'admin_orgao') return <Navigate to="/admin" replace />;

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <PageHeading title="Meus órgãos" />
      </div>
      {orgs.length === 0 && (
        <Card className="sm:col-span-2">
          <CardContent className="text-sm text-muted">
            Você ainda não está vinculado a nenhum órgão como gestor. Peça ao administrador do GDS para revisar seu vínculo.
          </CardContent>
        </Card>
      )}
      {orgs.map((org) => (
        <OrgCard key={org.id} name={org.nome}>
          <Link to="/gestor/orgaos/$orgId" params={{ orgId: String(org.id) }} className={orgCardLink}>
            Ver solicitações
          </Link>
        </OrgCard>
      ))}
    </div>
  );
}
