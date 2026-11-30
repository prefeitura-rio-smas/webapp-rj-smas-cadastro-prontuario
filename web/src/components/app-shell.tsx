import { Link } from '@tanstack/react-router';
import { LogOut } from 'lucide-react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/auth-provider';
import type { Role } from '@/types/api';

const roleLabels: Record<Role, string> = {
  admin: 'Administrador',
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
  | '/'
  | '/solicitar'
  | '/minhas-solicitacoes'
  | '/gestor'
  | '/gestor/solicitacoes'
  | '/admin'
  | '/admin/usuarios'
  | '/admin/solicitacoes';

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
  const role = me?.role;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <Brand />
          <nav className="flex flex-wrap items-center gap-1">
            {role === 'admin' ? (
              <>
                <NavItem to="/admin">Administração</NavItem>
                <NavItem to="/admin/usuarios">Usuários</NavItem>
                <NavItem to="/admin/solicitacoes">Solicitações</NavItem>
                <NavItem to="/solicitar">Nova solicitação</NavItem>
              </>
            ) : null}
            {role === 'gestor' ? (
              <>
                <NavItem to="/gestor">Meus órgãos</NavItem>
                <NavItem to="/gestor/solicitacoes">Solicitações</NavItem>
                <NavItem to="/solicitar">Nova solicitação</NavItem>
              </>
            ) : null}
            {role === 'preenchedor' ? (
              <>
                <NavItem to="/solicitar">Nova solicitação</NavItem>
                <NavItem to="/minhas-solicitacoes">Minhas solicitações</NavItem>
              </>
            ) : null}
          </nav>
          <div className="flex items-center gap-3">
            <div className="hidden text-right text-xs sm:block">
              <p className="font-medium text-slate-700">{user?.email ?? me?.email}</p>
              {role ? <p className="text-slate-500">{roleLabels[role]}</p> : null}
            </div>
            <Button variant="ghost" size="sm" onClick={() => void signOut()}>
              <LogOut className="h-4 w-4" aria-hidden="true" />
              Trocar de conta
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
