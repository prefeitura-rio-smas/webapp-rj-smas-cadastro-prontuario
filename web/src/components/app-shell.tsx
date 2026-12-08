import { Link, useMatchRoute, useRouter } from '@tanstack/react-router';
import { Compass, Home, KeyRound, LogOut, Menu, Plus, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { InstitutionalLogo } from '@/components/institutional-logo';
import { profileNavigation } from '@/components/profile-navigation';
import { ThemeToggle } from '@/components/theme-toggle';
import { env } from '@/config/env';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/features/auth/auth-provider';
import {
  ForcePasswordChangeScreen,
  PasswordStrengthChecklist,
} from '@/features/auth/force-password-change';
import { evaluatePasswordStrength } from '@/features/auth/password-strength';
import { GuidedTourDialog } from '@/features/onboarding/guided-tour';
import { InstallAppButton } from '@/features/pwa/install-app-button';
import { apiFetch } from '@/lib/api-client';
import type { Me, Role } from '@/types/api';

const roleLabels: Record<Role, string> = {
  admin: 'Master',
  gestor: 'Gestor local',
  preenchedor: 'Preenchedor',
};

const activeNavClass = 'bg-brand-soft font-semibold text-brand';
const newRequestClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-action px-4 py-2 text-sm font-semibold text-on-action transition-colors hover:bg-action-hover';

function NavItem({ to, sectionActive, children, onClick }: {
  to: ReturnType<typeof profileNavigation>[number]['to'] | '/' | '/admin/painel' | '/cadastro';
  sectionActive?: boolean;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <Link
      to={to}
      className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm transition-colors"
      activeOptions={{ exact: true, includeSearch: false }}
      activeProps={{ className: activeNavClass }}
      inactiveProps={
        sectionActive
          ? { className: activeNavClass, 'aria-current': 'location' }
          : { className: 'text-muted hover:bg-surface-muted hover:text-ink' }
      }
      onClick={onClick}
    >
      {children}
    </Link>
  );
}

export function AppShell({ me, children }: { me: Me; children: ReactNode }) {
  const { user, token, signOut } = useAuth();
  const matchRoute = useMatchRoute();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourDismissed, setTourDismissed] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const main = useRef<HTMLElement>(null);
  // No site de cadastro ou para solicitante comum não há atalhos para o painel: só acompanhamento e formulário.
  const cadastroSite = env.appMode === 'cadastro';
  const isRequesterOnly = me.role === 'preenchedor' && me.perfil !== 'admin_orgao';
  const homeTo = cadastroSite || isRequesterOnly ? '/cadastro' : me.perfil === 'admin_orgao' ? '/admin/painel' : '/';
  const navigation = profileNavigation(me).filter(({ to }) => !cadastroSite || to === '/minhas-solicitacoes');

  useEffect(() => router.subscribe('onResolved', ({ pathChanged }) => {
    if (pathChanged) setMenuOpen(false);
  }), [router]);

  function closeOnNavigation() {
    if (!menuOpen) return;
    setMenuOpen(false);
    main.current?.focus({ preventScroll: true });
  }

  async function handleChangeOwnPassword(event: FormEvent) {
    event.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(false);
    if (!currentPassword || !evaluatePasswordStrength(newPassword).isStrong) {
      setPasswordError('Informe a senha atual e uma nova senha forte.');
      return;
    }
    setPasswordSaving(true);
    try {
      await apiFetch<void>('/auth/change-password', {
        token,
        method: 'POST',
        body: { current_password: currentPassword, new_password: newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setPasswordSuccess(true);
    } catch (cause) {
      setPasswordError(cause instanceof Error ? cause.message : 'Não foi possível alterar a senha.');
    } finally {
      setPasswordSaving(false);
    }
  }

  const account = (
    <div className="min-w-0 text-xs lg:max-w-56 lg:text-right">
      <p className="font-medium wrap-anywhere text-ink">{user?.email}</p>
      <p className="text-muted">{me.perfil === 'admin_orgao' ? 'Administrador de órgão' : roleLabels[me.role]}</p>
    </div>
  );

  if (me.must_change_password) {
    return <ForcePasswordChangeScreen />;
  }

  const showTour = tourOpen || (me.onboarding_completed === false && !tourDismissed);

  return (
    <div className="flex min-h-dvh flex-col" onKeyDown={(event) => {
      if (event.key === 'Escape' && menuOpen) {
        event.preventDefault();
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    }}>
      <a href="#conteudo" className="sr-only z-10 rounded bg-surface p-3 text-brand focus:not-sr-only focus:absolute focus:top-2 focus:left-2">
        Ir para o conteúdo
      </a>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6 lg:py-4">
          <Link to={homeTo} onClick={closeOnNavigation}
            className="flex min-w-0 flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
            <InstitutionalLogo className="w-44 max-w-full sm:w-60" />
            <span className="flex items-center gap-2 text-xs font-semibold wrap-anywhere text-brand sm:border-l sm:border-line sm:pl-4 sm:text-base">
              <img
                src="/icons/icon.svg"
                alt=""
                width={28}
                height={28}
                className="size-6 shrink-0 rounded-md sm:size-7"
              />
              Cadastro Prontuário Social
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <div className="hidden lg:block">{account}</div>
            <InstallAppButton compact />
            <ThemeToggle />
            <Button ref={menuButton} variant="outline" aria-label="Menu" aria-expanded={menuOpen}
              aria-controls="navegacao-principal" className="w-11 px-0 lg:hidden"
              onClick={() => setMenuOpen(!menuOpen)}>
              {menuOpen ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
            </Button>
          </div>
        </div>

        <div className={`border-t border-line lg:block ${menuOpen ? 'block' : 'hidden'}`}>
          <nav id="navegacao-principal" aria-label="Navegação principal"
            className="mx-auto grid w-full max-w-6xl gap-2 px-4 py-3 sm:px-6 lg:flex lg:items-center lg:justify-between lg:gap-4 lg:py-2">
            <div className="grid gap-1 lg:flex lg:flex-wrap">
              <NavItem
                to={homeTo}
                onClick={closeOnNavigation}
              >
                <Home className="size-4" aria-hidden="true" />
                Início
              </NavItem>
              {navigation.map(({ to, label, sections, icon: Icon }) => (
                <NavItem key={to} to={to} onClick={closeOnNavigation}
                  sectionActive={sections?.some((section) => Boolean(matchRoute({ to: section })))}>
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  {label}
                </NavItem>
              ))}
            </div>

            <div className="grid gap-2 border-t border-line pt-3 lg:flex lg:shrink-0 lg:items-center lg:border-0 lg:pt-0">
              {env.appMode === 'admin' ? (
                env.cadastroUrl ? (
                  <a href={env.cadastroUrl} target="_blank" rel="noreferrer" className={newRequestClass}>
                    <Plus className="size-4" aria-hidden="true" />
                    Nova solicitação
                  </a>
                ) : null
              ) : (
                <Link to="/cadastro" onClick={closeOnNavigation} className={newRequestClass}
                  activeOptions={{ exact: true }} activeProps={{ className: 'ring-2 ring-focus ring-offset-2 ring-offset-surface' }}>
                  <Plus className="size-4" aria-hidden="true" />
                  Nova solicitação
                </Link>
              )}
              <div className="px-2 pt-2 lg:hidden">{account}</div>
              {user && (
                <>
                  {token && (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="justify-start px-2 lg:justify-center"
                        onClick={() => setTourOpen(true)}
                      >
                        <Compass className="size-4" aria-hidden="true" />
                        Tour
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="justify-start px-2 lg:justify-center"
                        onClick={() => {
                          setPasswordError(null);
                          setPasswordSuccess(false);
                          setCurrentPassword('');
                          setNewPassword('');
                          setPasswordModalOpen(true);
                        }}
                      >
                        <KeyRound className="size-4" aria-hidden="true" />
                        Alterar senha
                      </Button>
                    </>
                  )}
                  <Button variant="ghost" size="sm" className="justify-start px-2 lg:justify-center" onClick={() => void signOut()}>
                    <LogOut className="size-4" aria-hidden="true" />
                    Trocar de conta
                  </Button>
                </>
              )}
            </div>
          </nav>
        </div>
      </header>
      <main ref={main} id="conteudo" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      <footer className="border-t border-line px-4 py-4 text-center text-xs text-muted">
        Cadastro Prontuário Social · SMAS/Prefeitura do Rio
      </footer>
      {passwordModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="alterar-senha-titulo"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-xl border border-line bg-surface p-5 shadow-lg">
            <div className="flex items-center justify-between gap-2">
              <h2 id="alterar-senha-titulo" className="text-lg font-semibold text-brand">Alterar minha senha</h2>
              <Button variant="ghost" size="sm" aria-label="Fechar" onClick={() => setPasswordModalOpen(false)}>
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <form onSubmit={(event) => void handleChangeOwnPassword(event)} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="own-current-password">Senha atual</Label>
                <Input
                  id="own-current-password"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="own-new-password">Nova senha</Label>
                <Input
                  id="own-new-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  placeholder="Digite uma senha forte"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  required
                />
              </div>
              <PasswordStrengthChecklist password={newPassword} />
              {passwordError && <p role="alert" className="rounded-lg bg-error-soft p-2.5 text-sm text-error">{passwordError}</p>}
              {passwordSuccess && <p role="status" className="rounded-lg bg-success-soft p-2.5 text-sm text-success">Senha alterada com sucesso.</p>}
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="outline" size="sm" onClick={() => setPasswordModalOpen(false)}>
                  Fechar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={passwordSaving || !evaluatePasswordStrength(newPassword).isStrong || !currentPassword}
                >
                  {passwordSaving ? 'Salvando…' : 'Salvar nova senha'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
      <GuidedTourDialog
        me={me}
        token={token}
        open={showTour}
        startDirectly={tourOpen}
        onClose={() => {
          setTourOpen(false);
          setTourDismissed(true);
        }}
      />
    </div>
  );
}
