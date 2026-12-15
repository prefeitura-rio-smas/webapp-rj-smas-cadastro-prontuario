import { createFileRoute, Link, Navigate } from '@tanstack/react-router';
import { ClipboardList } from 'lucide-react';

import { PageHeading } from '@/components/page-heading';
import { buttonVariants } from '@/components/ui/button-variants';
import { Card, CardContent } from '@/components/ui/card';
import { OrgCard } from '@/features/admin/org-card';
import { useAuth } from '@/features/auth/auth-provider';

export const Route = createFileRoute('/_auth/gestor/')({
  component: GestorOrgsPage,
});

function GestorOrgsPage() {
  const { me } = useAuth();
  const orgs = me?.orgs ?? [];

  if (me?.perfil === 'admin_orgao') return <Navigate to="/admin" replace />;

  return (
    <div className="space-y-5">
      <PageHeading title="Meus órgãos" />
      {orgs.length === 0 ? (
        <Card>
          <CardContent className="text-sm text-muted">
            Você ainda não está vinculado a nenhum órgão como gestor. Peça ao administrador da plataforma para revisar seu vínculo.
          </CardContent>
        </Card>
      ) : (
        <ul aria-label="Órgãos vinculados" className="space-y-3">
          {orgs.map((org) => (
            <li key={org.id}>
              <OrgCard name={org.nome}>
                <Link to="/gestor/orgaos/$orgId" params={{ orgId: String(org.id) }} className={buttonVariants()}>
                  <ClipboardList className="size-4 shrink-0" aria-hidden="true" />
                  Ver solicitações
                </Link>
              </OrgCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
