import { createFileRoute } from '@tanstack/react-router';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-provider';
import { useOrgs } from '@/features/catalog/api/queries';

export const Route = createFileRoute('/_auth/admin')({
  component: AdminPage,
});

function AdminPage() {
  const { me, token } = useAuth();
  const orgs = useOrgs(token);
  const isAdmin = me?.role === 'super_admin';

  if (!isAdmin) {
    return (
      <Card>
        <CardContent className="text-sm text-slate-600">
          Acesso restrito ao administrador do GDS.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Administração</h1>
        <p className="mt-1 text-sm text-slate-600">
          Cadastro de órgãos, gestores, unidades e tipos. O cadastro completo entra na próxima fase.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Órgãos</CardTitle>
        </CardHeader>
        <CardContent>
          {orgs.isLoading ? <p className="text-sm text-slate-600">Carregando…</p> : null}
          {orgs.isError ? (
            <p className="text-sm text-red-700">Falha ao carregar os órgãos.</p>
          ) : null}
          <ul className="divide-y divide-slate-100">
            {(orgs.data ?? []).map((org) => (
              <li key={org.id} className="flex items-center justify-between py-2 text-sm">
                <span className="font-medium text-slate-800">{org.nome}</span>
                <span className="text-xs uppercase tracking-wide text-slate-500">{org.slug}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
