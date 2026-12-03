import { createFileRoute, Outlet } from '@tanstack/react-router';

import { RequireRole } from '@/features/auth/require-role';

export const Route = createFileRoute('/_auth/admin')({
  component: AdminLayout,
});

function AdminLayout() {
  return (
    <RequireRole roles={['admin']}>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Administração</h1>
          <p className="mt-1 text-sm text-slate-600">
            Órgãos, gestores, unidades, tipos de profissional e todas as solicitações.
          </p>
        </div>
        <Outlet />
      </div>
    </RequireRole>
  );
}
