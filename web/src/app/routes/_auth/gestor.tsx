import { createFileRoute, Link, Outlet } from '@tanstack/react-router';

import { RequireRole } from '@/features/auth/require-role';

export const Route = createFileRoute('/_auth/gestor')({
  component: GestorLayout,
});

const tabs = [
  { to: '/gestor', label: 'Meus órgãos' },
  { to: '/gestor/solicitacoes', label: 'Solicitações' },
] as const;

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
        <nav className="flex flex-wrap gap-1 border-b border-slate-200 pb-2">
          {tabs.map((tab) => (
            <Link
              key={tab.to}
              to={tab.to}
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
              activeProps={{ className: 'bg-sky-50 text-sky-800' }}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
        <Outlet />
      </div>
    </RequireRole>
  );
}
