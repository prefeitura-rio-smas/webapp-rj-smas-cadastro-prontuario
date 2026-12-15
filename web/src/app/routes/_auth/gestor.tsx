import { createFileRoute, Outlet } from '@tanstack/react-router';

import { AccessDenied } from '@/features/auth/require-role';
import { useAuth } from '@/features/auth/auth-provider';

export const Route = createFileRoute('/_auth/gestor')({
  component: GestorLayout,
});

function GestorLayout() {
  const { me } = useAuth();
  return me?.role === 'admin' || me?.perfil === 'admin_orgao' ? <Outlet /> : <AccessDenied />;
}
