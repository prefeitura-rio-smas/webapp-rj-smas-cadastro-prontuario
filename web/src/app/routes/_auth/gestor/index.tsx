import { createFileRoute, Link } from '@tanstack/react-router';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-provider';

export const Route = createFileRoute('/_auth/gestor/')({
  component: GestorOrgsPage,
});

function GestorOrgsPage() {
  const { me } = useAuth();
  const orgs = me?.orgs ?? [];

  if (orgs.length === 0) {
    return (
      <Card>
        <CardContent className="text-sm text-slate-600">
          Você ainda não está vinculado a nenhum órgão como gestor. Peça ao administrador do GDS para
          fazer o vínculo.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {orgs.map((org) => (
        <Card key={org.id}>
          <CardHeader>
            <CardTitle className="text-base">{org.nome}</CardTitle>
            <CardDescription>{org.slug}</CardDescription>
          </CardHeader>
          <CardContent>
            <Link
              to="/gestor/orgaos/$orgId"
              params={{ orgId: String(org.id) }}
              className="text-sm font-medium text-sky-700 hover:underline"
            >
              Gerenciar unidades, tipos e solicitações
            </Link>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
