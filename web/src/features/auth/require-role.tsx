import { useEffect, useRef, type ReactNode } from 'react';

import { InstitutionalLogo } from '@/components/institutional-logo';
import { PageHeading } from '@/components/page-heading';
import { ThemeToggle } from '@/components/theme-toggle';
import { Card } from '@/components/ui/card';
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
  const { isGoogleConfigured, promptGoogle } = useAuth();
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const showGoogle = canSignIn && !loading && isGoogleConfigured;

  useEffect(() => {
    if (!showGoogle) return;
    const controller = new AbortController();
    void promptGoogle(googleButtonRef.current, { panel: true, signal: controller.signal });
    return () => controller.abort();
  }, [showGoogle, promptGoogle]);

  return (
    <main className="service-entry">
      <div className="service-entry-layout">
        <header className="service-hero service-entry-hero">
          <div className="service-hero-pattern" aria-hidden="true" />
          <InstitutionalLogo onBlue className="w-56 max-w-full sm:w-72" />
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
            Entre com a conta Google institucional autorizada pelo Master.
          </p>
          {(!canSignIn || !isGoogleConfigured) && (
            <p role="status" className="rounded-lg bg-brand-soft p-3 text-sm text-brand">
              O login com Google ainda não está configurado neste ambiente.
            </p>
          )}
          {loading && <Spinner label="Verificando acesso…" />}
          {showGoogle && <div ref={googleButtonRef} />}
          {error && <p role="alert" className="rounded-lg bg-error-soft p-3 text-sm text-error">{error}</p>}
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
