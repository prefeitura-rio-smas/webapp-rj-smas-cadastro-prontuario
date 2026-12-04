import { createFileRoute, Outlet } from '@tanstack/react-router';

import { RequireRole } from '@/features/auth/require-role';

export const Route = createFileRoute('/_auth/gestor')({
  component: GestorLayout,
});

function GestorLayout() {
  return (
    <RequireRole roles={['admin', 'gestor']}>
      <Outlet />
    </RequireRole>
  );
}
