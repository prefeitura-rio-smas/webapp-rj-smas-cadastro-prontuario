import { createFileRoute, Navigate } from '@tanstack/react-router';

import { FullPageLoader } from '@/components/ui/spinner';
import { AuthGateMessage } from '@/features/auth/require-role';
import { useAuth } from '@/features/auth/auth-provider';

export const Route = createFileRoute('/')({
  component: HomePage,
});

function HomePage() {
  const { user, me, isLoading, error, signIn } = useAuth();

  if (isLoading) return <FullPageLoader />;
  if (!user) return <AuthGateMessage error={error} onRetry={() => void signIn()} />;
  if (!me) return <FullPageLoader />;

  if (me.role === 'admin' || me.perfil === 'admin_orgao') return <Navigate to="/admin" />;
  if (me.role === 'gestor') return <Navigate to="/gestor" />;
  return <Navigate to="/solicitar" />;
}
