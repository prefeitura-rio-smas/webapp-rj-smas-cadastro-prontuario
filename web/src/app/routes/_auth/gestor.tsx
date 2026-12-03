import { createFileRoute, Outlet } from '@tanstack/react-router';

import { RequireRole } from '@/features/auth/require-role';

export const Route = createFileRoute('/_auth/gestor')({
  component: GestorLayout,
});

function GestorLayout() {
  return (
    <RequireRole roles={['admin', 'gestor']}>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Gestão do órgão</h1>
          <p className="mt-1 text-sm text-slate-600">
            Unidades e tipos de profissional usados no formulário do seu órgão.
          </p>
        </div>
        <Outlet />
      </div>
    </RequireRole>
  );
}
