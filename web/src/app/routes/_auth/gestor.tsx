import { createFileRoute, Navigate } from '@tanstack/react-router';

import { useAuth } from '@/features/auth/auth-provider';
import { AccessDenied } from '@/features/auth/require-role';

export const Route = createFileRoute('/_auth/gestor')({
  component: GestorRedirect,
});

function GestorRedirect() {
  const { me } = useAuth();
  return me?.role === 'admin' || me?.perfil === 'admin_orgao'
    ? <Navigate to="/admin" replace />
    : <AccessDenied />;
}
