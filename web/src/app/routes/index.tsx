import { createFileRoute, Navigate } from '@tanstack/react-router';

import { MasterDashboard } from '@/features/admin/master-dashboard';
import { AuthGateMessage } from '@/features/auth/require-role';
import { useAuth } from '@/features/auth/auth-provider';

export const Route = createFileRoute('/')({
  component: HomePage,
});

function HomePage() {
  const { user, me, token, isLoading, error, canSignIn } = useAuth();

  if (isLoading || !user || !me) {
    return <AuthGateMessage loading={isLoading} error={error} canSignIn={canSignIn} />;
  }

  if (me.role !== 'admin') {
    if (me.perfil === 'admin_orgao') {
      return <Navigate to="/admin/painel" replace />;
    }
    if (me.role === 'gestor') {
      return <Navigate to="/gestor/solicitacoes" search={{ tipo: 'cadastro' }} replace />;
    }
    return <Navigate to="/cadastro" replace />;
  }

  return <MasterDashboard token={token} />;
}
