import { Link } from '@tanstack/react-router';
import { ArrowRight } from 'lucide-react';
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
        description="Sua conta não tem permissão para esta área. Peça ao administrador da plataforma para conferir seu perfil e vínculo de órgão."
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
    <div className="panel-entry flex min-h-dvh flex-col">
      <header className="border-t-4 border-t-(--entry-blue) border-b border-b-line bg-surface">
        <div className="mx-auto flex max-w-[72rem] items-center justify-between gap-4 px-4 py-4 sm:px-8 sm:py-5">
          <InstitutionalLogo className="w-44 min-w-0 sm:w-64" />
          <div className="flex shrink-0 items-center gap-2">
            <InstallAppButton compact />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-[72rem] flex-1 content-start items-center gap-8 px-4 pt-9 pb-12 sm:px-8 sm:py-12 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] md:content-center md:pb-20 lg:gap-16">
        <div className="space-y-4 sm:space-y-5">
          <h1 className="text-[clamp(2rem,5vw,3.75rem)] leading-[1.05] font-black tracking-[-0.03em] text-(--entry-heading) uppercase">
            <span className="block">Cadastro</span>{' '}Prontuário Social
          </h1>
          <p className="max-w-[38ch] text-base leading-relaxed text-muted sm:text-lg">
            Gestão de solicitações de acesso ao Prontuário Carioca de Proteção Social.
          </p>
        </div>

        <section className="rounded-xl border border-line bg-surface" aria-labelledby="acesso-institucional">
          <div className="space-y-5 px-4 py-6 sm:px-7 sm:py-8">
            <div className="space-y-2">
              <h2 id="acesso-institucional" className="text-xl font-black tracking-tight text-(--entry-heading) uppercase sm:text-2xl">
                Acesso ao painel
              </h2>
              <p className="text-sm leading-relaxed text-muted">
                Entre com sua conta Google institucional autorizada.
              </p>
            </div>

            <div className="min-h-10 space-y-3">
              {(!canSignIn || !isGoogleConfigured) && (
                <p role="status" className="rounded-lg bg-brand-soft p-3 text-sm text-brand">
                  O login com Google ainda não está configurado neste ambiente.
                </p>
              )}
              {loading && <Spinner label="Verificando acesso…" />}
              {showGoogle && <div ref={googleButtonRef} />}
              {error && <p role="alert" className="rounded-lg bg-error-soft p-3 text-sm text-error">{error}</p>}
            </div>
          </div>

          <Link
            to="/cadastro"
            className="group flex items-center justify-between gap-4 rounded-b-xl border-t border-line px-4 py-4 text-sm text-(--entry-heading) hover:bg-surface-hover sm:px-7 sm:py-5"
            aria-labelledby="solicitar-acesso"
            aria-describedby="descricao-solicitar-acesso"
          >
            <span className="grid gap-1">
              <span id="solicitar-acesso" className="font-semibold group-hover:underline">Solicitar acesso</span>
              <span id="descricao-solicitar-acesso" className="text-muted">
                Cadastro ou alteração de conta
              </span>
            </span>
            <ArrowRight className="size-5 shrink-0" aria-hidden="true" />
          </Link>
        </section>
      </main>
    </div>
  );
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { me } = useAuth();

  if (!me || !roles.includes(me.role)) return <AccessDenied />;
  return <>{children}</>;
}
