import { Link, useMatchRoute } from '@tanstack/react-router';
import { LogOut, Plus } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-provider';
import type { Role } from '@/types/api';

const roleLabels: Record<Role, string> = {
  admin: 'Master',
  gestor: 'Gestor local',
  preenchedor: 'Preenchedor',
};

function Brand() {
  return (
    <Link to="/" className="flex flex-col leading-tight">
      <span className="text-sm font-semibold uppercase tracking-wide text-sky-700">Prefeitura do Rio</span>
      <span className="text-lg font-bold text-slate-900">Cadastro Prontuário Social</span>
    </Link>
  );
}

type NavPath =
  | '/minhas-solicitacoes'
  | '/gestor'
  | '/gestor/solicitacoes'
  | '/admin'
  | '/admin/usuarios'
  | '/admin/solicitacoes';

const activeNavClass = 'bg-sky-50 text-sky-800';

function NavItem({
  to,
  sectionActive,
  children,
}: {
  to: NavPath;
  sectionActive?: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      to={to}
      className="rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
      activeOptions={{ exact: true }}
      activeProps={{ className: activeNavClass }}
      inactiveProps={
        sectionActive
          ? { className: activeNavClass, 'aria-current': 'location' }
          : { className: 'text-slate-700 hover:bg-slate-100 hover:text-slate-900' }
      }
    >
      {children}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, me, signOut } = useAuth();
  const matchRoute = useMatchRoute();
  const isMaster = me?.role === 'admin';
  const isOrgAdmin = me?.perfil === 'admin_orgao';
  const isGestor = me?.role === 'gestor';
  const roleLabel = isOrgAdmin ? 'Administrador de órgão' : me && roleLabels[me.role];

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:py-4">
          <Brand />
          <div className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 sm:w-auto">
            <div className="min-w-0 text-xs sm:text-right">
              <p className="hidden font-medium break-all text-slate-700 sm:block">{user?.email ?? me?.email}</p>
              {roleLabel && <p className="text-slate-600">{roleLabel}</p>}
            </div>
            <Button variant="ghost" size="sm" onClick={() => void signOut()}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Trocar de conta
            </Button>
          </div>
        </div>
        {me && (
          <div className="border-t border-slate-100">
            <nav
              aria-label="Navegação principal"
              className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2"
            >
              <div className="flex flex-wrap items-center gap-1">
                {(isMaster || isOrgAdmin) && (
                  <NavItem to="/admin" sectionActive={Boolean(matchRoute({ to: '/admin/orgaos/$orgId' }))}>
                    {isMaster ? 'Órgãos' : 'Órgãos administrados'}
                  </NavItem>
                )}
                {isMaster && <NavItem to="/admin/usuarios">Usuários</NavItem>}
                {isGestor && (
                  <NavItem to="/gestor" sectionActive={Boolean(matchRoute({ to: '/gestor/orgaos/$orgId' }))}>
                    {isOrgAdmin ? 'Órgãos sob gestão' : 'Meus órgãos'}
                  </NavItem>
                )}
                {isMaster || isOrgAdmin ? (
                  <NavItem to="/admin/solicitacoes" sectionActive={Boolean(matchRoute({ to: '/gestor/solicitacoes' }))}>
                    Solicitações
                  </NavItem>
                ) : isGestor ? (
                  <NavItem to="/gestor/solicitacoes">Solicitações</NavItem>
                ) : (
                  <NavItem to="/minhas-solicitacoes">Minhas solicitações</NavItem>
                )}
              </div>
              <Link
                to="/solicitar"
                className="inline-flex items-center gap-2 rounded-lg bg-sky-700 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-sky-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
                activeOptions={{ exact: true }}
                activeProps={{ className: 'ring-2 ring-sky-700 ring-offset-2' }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nova solicitação
              </Link>
            </nav>
          </div>
        )}
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
      <footer className="border-t border-slate-200 py-4 text-center text-xs text-slate-500">
        Cadastro Prontuário Social · SMAS/Prefeitura do Rio
      </footer>
    </div>
  );
}
