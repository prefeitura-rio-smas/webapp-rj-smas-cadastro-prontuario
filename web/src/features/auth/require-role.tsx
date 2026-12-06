import { useEffect, useRef, type ReactNode } from 'react';

import { InstitutionalLogo } from '@/components/institutional-logo';
import { PageHeading } from '@/components/page-heading';
import { ThemeToggle } from '@/components/theme-toggle';
import { Card } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-provider';
import { DomainWarningDialog } from '@/features/auth/domain-warning-dialog';
import { EmailEntry } from '@/features/auth/email-entry';
import { cancelOneTap } from '@/features/auth/one-tap';
import { resolvePanelMe } from '@/features/auth/panel-access';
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
  const { isGoogleConfigured, promptGoogle, rejectedEmail } = useAuth();
  const button = useRef<HTMLDivElement>(null);
  const dialogButton = useRef<HTMLDivElement>(null);
  const waiting = canSignIn && !loading;

  useEffect(() => {
    if (!waiting || !isGoogleConfigured) return;
    const target = rejectedEmail !== null ? dialogButton.current : button.current;
    void promptGoogle(target);
    return () => cancelOneTap();
  }, [waiting, isGoogleConfigured, rejectedEmail, promptGoogle]);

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
              Acesso institucional
            </h2>
            <div className="flex items-center gap-2">
              <InstallAppButton compact />
              <ThemeToggle />
            </div>
          </div>
          <p className="text-sm leading-relaxed text-muted">
            {isGoogleConfigured ? 'Entre com sua conta oficial @prefeitura.rio.' : 'Informe seu e-mail @prefeitura.rio.'}
          </p>
          {!canSignIn && (
            <p role="status" className="rounded-lg bg-brand-soft p-3 text-sm text-brand">
              O login institucional ainda não está configurado neste ambiente.
            </p>
          )}
          {loading && <Spinner label="Verificando acesso…" />}
          {waiting && (
            <>
              {error && (
                <p role="alert" className="rounded-lg bg-error-soft p-3 text-sm text-error">
                  {error}
                </p>
              )}
              {isGoogleConfigured ? (
                <>
                  {rejectedEmail === null && <div ref={button} className="flex justify-center" />}
                  {rejectedEmail !== null && (
                    <DomainWarningDialog email={rejectedEmail || null} googleButtonRef={dialogButton} />
                  )}
                </>
              ) : (
                <>
                  <EmailEntry />
                  {rejectedEmail !== null && <DomainWarningDialog email={rejectedEmail || null} />}
                </>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { me } = useAuth();
  const panelMe = resolvePanelMe(me);

  if (!roles.includes(panelMe.role)) return <AccessDenied />;
  return <>{children}</>;
}
