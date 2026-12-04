import { createFileRoute } from '@tanstack/react-router';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { RequireRole } from '@/features/auth/require-role';
import { useAuth } from '@/features/auth/auth-provider';
import { useAdminUsers, useUpdateUserRole } from '@/features/admin/api/queries';

export const Route = createFileRoute('/_auth/admin/usuarios')({
  component: () => <RequireRole roles={['admin']}><AdminUsersPage /></RequireRole>,
});

function AdminUsersPage() {
  const { token } = useAuth();
  const users = useAdminUsers(token);
  const updateRole = useUpdateUserRole(token);

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>Usuários</CardTitle>
          <CardDescription>
            Gerencie perfis Master. Os vínculos locais são definidos no órgão.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {users.isLoading ? <p className="text-sm text-slate-600">Carregando…</p> : null}
          {users.isError ? <p className="text-sm text-red-700">Falha ao carregar usuários.</p> : null}
          {updateRole.isError ? (
            <p className="mb-2 text-sm text-red-700">{updateRole.error.message}</p>
          ) : null}
          <ul className="divide-y divide-slate-100">
            {(users.data ?? []).map((user) => (
              <li key={user.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">{user.nome ?? user.email}</p>
                  <p className="text-xs text-slate-500">
                    {user.email} · {user.orgs.length > 0 ? `gestor de ${user.orgs.map((org) => org.nome).join(', ')}` : 'sem órgão'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Select
                    value={user.role}
                    onChange={(event) =>
                      void updateRole.mutateAsync({
                        userId: user.id,
                        role: event.target.value as 'admin' | 'preenchedor',
                      })
                    }
                    className="h-9 w-40"
                  >
                    <option value="preenchedor">Preenchedor</option>
                    <option value="admin">Master</option>
                  </Select>
                </div>
              </li>
            ))}
            {(users.data ?? []).length === 0 ? (
              <li className="py-2 text-sm text-slate-600">Nenhum usuário ainda.</li>
            ) : null}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
