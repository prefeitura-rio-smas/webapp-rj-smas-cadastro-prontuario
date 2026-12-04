import { createFileRoute, Outlet } from '@tanstack/react-router';

import { useAuth } from '@/features/auth/auth-provider';
import { RequireRole } from '@/features/auth/require-role';

export const Route = createFileRoute('/_auth/admin')({
  component: AdminLayout,
});

function AdminLayout() {
  const { me } = useAuth();
  const isOrgAdmin = me?.perfil === 'admin_orgao';
  const content = (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Administração</h1>
        <p className="mt-1 text-sm text-slate-600">
          {isOrgAdmin
            ? 'Unidades, tipos de profissional e solicitações do seu órgão.'
            : 'Órgãos, gestores, unidades, tipos de profissional e solicitações.'}
        </p>
      </div>
      <Outlet />
    </div>
  );

  return isOrgAdmin ? content : <RequireRole roles={['admin']}>{content}</RequireRole>;
}
