import { useState, type FormEvent, type ReactNode } from 'react';

import { InstitutionalLogo } from '@/components/institutional-logo';
import { PageHeading } from '@/components/page-heading';
import { ThemeToggle } from '@/components/theme-toggle';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-provider';
import { InstallAppButton } from '@/features/pwa/install-app-button';
import type { Role } from '@/types/api';

export function AccessDenied() {
  return (
    <Card className="p-5 sm:p-8">
      <PageHeading
        title="Acesso não autorizado"
        description="Sua conta não tem permissão para esta área. Peça ao administrador do GDS para conferir seu vínculo."
      />
    </Card>
  );
}

export function AuthGateMessage({ error, loading, canSignIn = true }: {
  error?: string | null;
  loading?: boolean;
  canSignIn?: boolean;
}) {
  const { loginWithPassword } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const waiting = canSignIn && !loading;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setValidationError('Informe um e-mail válido.');
      return;
    }
    if (!password) {
      setValidationError('Informe sua senha.');
      return;
    }
    setValidationError(null);
    await loginWithPassword(trimmedEmail, password);
  }

  const displayError = validationError ?? error;

  return (
    <main className="service-entry">
      <div className="service-entry-layout">
        <header className="service-hero service-entry-hero">
          <div className="service-hero-pattern" aria-hidden="true" />
          <div className="flex items-center gap-3">
            <InstitutionalLogo onBlue className="w-56 max-w-full sm:w-72" />
            <img
              src="/icons/icon.svg"
              alt=""
              width={44}
              height={44}
              className="size-10 shrink-0 rounded-xl ring-1 ring-white/25 sm:size-11"
            />
          </div>
          <h1>Cadastro Prontuário Social</h1>
          <p className="service-hero-copy text-sm sm:text-base">
            Solicite e acompanhe o acesso das equipes da Assistência Social ao Prontuário Carioca.
          </p>
        </header>
        <section className="service-entry-panel space-y-4" aria-labelledby="acesso-institucional">
          <div className="flex items-start justify-between gap-3">
            <h2 id="acesso-institucional" className="pt-1 text-xl font-bold tracking-tight text-brand sm:text-2xl">
              Acesso ao painel
            </h2>
            <div className="flex items-center gap-2">
              <InstallAppButton compact />
              <ThemeToggle />
            </div>
          </div>
          <p className="text-sm leading-relaxed text-muted">
            Entre com o e-mail e a senha cadastrados pelo administrador.
          </p>
          {!canSignIn && (
            <p role="status" className="rounded-lg bg-brand-soft p-3 text-sm text-brand">
              O login ainda não está configurado neste ambiente.
            </p>
          )}
          {loading && <Spinner label="Verificando acesso…" />}
          {waiting && (
            <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4" noValidate>
              {displayError && (
                <p role="alert" className="rounded-lg bg-error-soft p-3 text-sm text-error">
                  {displayError}
                </p>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="login-email">E-mail</Label>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="username"
                  placeholder="seu.email@prefeitura.rio"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="login-password">Senha</Label>
                <Input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Digite sua senha"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                Entrar
              </Button>
            </form>
          )}
        </section>
      </div>
    </main>
  );
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { me } = useAuth();

  if (!me || !roles.includes(me.role)) return <AccessDenied />;
  return <>{children}</>;
}
