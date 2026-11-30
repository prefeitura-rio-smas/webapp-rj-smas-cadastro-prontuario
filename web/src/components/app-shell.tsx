import { Link } from '@tanstack/react-router';
import { LogOut } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-provider';

function Brand() {
  return (
    <Link to="/" className="flex flex-col leading-tight">
      <span className="text-sm font-semibold uppercase tracking-wide text-sky-700">Prefeitura do Rio</span>
      <span className="text-lg font-bold text-slate-900">Cadastro Prontuário Social</span>
    </Link>
  );
}

type NavPath = '/' | '/solicitar' | '/minhas-solicitacoes' | '/gestor' | '/admin';

function NavItem({ to, children }: { to: NavPath; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
      activeProps={{ className: 'bg-sky-50 text-sky-800' }}
    >
      {children}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, me, signOut } = useAuth();
  const isGestor = (me?.orgs.length ?? 0) > 0;
  const isAdmin = me?.role === 'super_admin';

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <Brand />
          <nav className="flex flex-wrap items-center gap-1">
            <NavItem to="/solicitar">Nova solicitação</NavItem>
            <NavItem to="/minhas-solicitacoes">Solicitações</NavItem>
            {isGestor ? <NavItem to="/gestor">Gestão do órgão</NavItem> : null}
            {isAdmin ? <NavItem to="/admin">Administração</NavItem> : null}
          </nav>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-slate-500 sm:inline">{user?.email ?? me?.email}</span>
            <Button variant="ghost" size="sm" onClick={() => void signOut()}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Sair
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
      <footer className="border-t border-slate-200 py-4 text-center text-xs text-slate-500">
        Cadastro Prontuário Social · SMAS/Prefeitura do Rio
      </footer>
    </div>
  );
}
