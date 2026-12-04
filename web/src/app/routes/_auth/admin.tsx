import { createFileRoute, Outlet } from '@tanstack/react-router';

import { useAuth } from '@/features/auth/auth-provider';
import { RequireRole } from '@/features/auth/require-role';

export const Route = createFileRoute('/_auth/admin')({
  component: AdminLayout,
});

function AdminLayout() {
  const { me } = useAuth();
  const isOrgAdmin = me?.perfil === 'admin_orgao';
  const content = <Outlet />;

  return isOrgAdmin ? content : <RequireRole roles={['admin']}>{content}</RequireRole>;
}
