import { createFileRoute, Outlet } from '@tanstack/react-router';

import { useAuth } from '@/features/auth/auth-provider';
import { AuthGateMessage } from '@/features/auth/require-role';

export const Route = createFileRoute('/_auth')({
  component: AuthLayout,
});

function AuthLayout() {
  const { user, me, isLoading, error, canSignIn } = useAuth();

  if (isLoading || !user || !me) {
    return <AuthGateMessage loading={isLoading} error={error} canSignIn={canSignIn} />;
  }

  return <Outlet />;
}
