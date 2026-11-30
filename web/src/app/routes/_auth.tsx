import { createFileRoute, Navigate, Outlet } from '@tanstack/react-router';

import { AppShell } from '@/components/app-shell';
import { FullPageLoader } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-provider';

export const Route = createFileRoute('/_auth')({
  component: AuthLayout,
});

function AuthLayout() {
  const { user, isLoading } = useAuth();

  if (isLoading) return <FullPageLoader />;
  if (!user) return <Navigate to="/login" />;

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
