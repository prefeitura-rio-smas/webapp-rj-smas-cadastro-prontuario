import { Link } from '@tanstack/react-router';
import { ArrowRight, Building2, FileSliders, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

import { InstitutionalLogo } from '@/components/institutional-logo';
import { PageHeading } from '@/components/page-heading';
import { ThemeToggle } from '@/components/theme-toggle';
import { Card } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-provider';
import { InstallAppButton } from '@/features/pwa/install-app-button';
import type { Role } from '@/types/api';

const platformHighlights = [
  {
    icon: Building2,
    title: 'Gestão multiórgão',
    description: 'Cada órgão administra suas unidades, profissões e equipe de forma independente.',
  },
  {
    icon: FileSliders,
    title: 'Formulários configuráveis',
    description: 'Campos opcionais e perguntas adicionais personalizados por órgão.',
  },
  {
    icon: ShieldCheck,
    title: 'Solicitações e auditoria',
    description: 'Acompanhamento de fila por perfil, exportações e controles de privacidade.',
  },
] as const;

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
    <main className="service-entry">
      <div className="service-entry-layout">
        <header className="service-hero service-entry-hero">
          <div className="service-hero-pattern" aria-hidden="true" />
          <InstitutionalLogo onBlue className="w-52 max-w-full sm:w-64" />
          <div className="space-y-3">
            <p className="inline-flex w-fit items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-[#e2edff]">
              Administração Multiórgão · Prefeitura do Rio
            </p>
            <h1>Cadastro Prontuário Social</h1>
            <p className="service-hero-copy text-sm sm:text-base">
              Plataforma administrativa multiórgão para gestão de catálogos, formulários e solicitações de acesso ao Prontuário Carioca.
            </p>
          </div>
          <ul className="space-y-3 border-t border-white/15 pt-5">
            {platformHighlights.map(({ icon: Icon, title, description }) => (
              <li key={title} className="flex items-start gap-3">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-white/12 text-[#e2edff]">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-white">{title}</p>
                  <p className="text-xs leading-relaxed text-[#cfe0f5]">{description}</p>
                </div>
              </li>
            ))}
          </ul>
        </header>

        <section className="service-entry-panel" aria-labelledby="acesso-institucional">
          <div className="flex items-center justify-end gap-2 border-b border-line/70 pb-4">
            <InstallAppButton compact />
            <ThemeToggle />
          </div>

          <div className="my-auto space-y-5 py-8">
            <div className="space-y-2">
              <p className="text-xs font-semibold tracking-wider uppercase text-subtle">
                Área administrativa
              </p>
              <h2 id="acesso-institucional" className="text-2xl font-bold tracking-tight text-brand">
                Acesso ao painel
              </h2>
              <p className="text-sm leading-relaxed text-muted">
                Entre com sua conta Google institucional autorizada para gerenciar órgãos, formulários e solicitações.
              </p>
            </div>

            <div className="space-y-3 rounded-xl border border-line bg-surface-muted/50 p-4">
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

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-4 text-xs text-muted">
            <span>Precisa apenas solicitar acesso ao sistema?</span>
            <Link
              to="/cadastro"
              className="inline-flex items-center gap-1 font-semibold text-brand hover:underline"
            >
              Abrir formulário
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </Link>
          </div>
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
