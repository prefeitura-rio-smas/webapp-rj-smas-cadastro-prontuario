import { createFileRoute, Outlet } from '@tanstack/react-router';

import { AppShell } from '@/components/app-shell';
import { FullPageLoader } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-provider';
import { AuthGateMessage } from '@/features/auth/require-role';

export const Route = createFileRoute('/_auth')({
  component: AuthLayout,
});

function AuthLayout() {
  const { user, isLoading, error, signIn } = useAuth();

  if (isLoading) return <FullPageLoader />;
  if (!user) return <AuthGateMessage error={error} onRetry={() => void signIn()} />;

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
