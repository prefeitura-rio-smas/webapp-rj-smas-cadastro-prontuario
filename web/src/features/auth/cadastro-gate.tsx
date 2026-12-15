import { Link } from '@tanstack/react-router';
import { useEffect, useRef, type ReactNode } from 'react';

import { InstitutionalLogo } from '@/components/institutional-logo';
import { Button } from '@/components/ui/button';
import { buttonVariants } from '@/components/ui/button-variants';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-provider';
import { DomainWarningDialog } from '@/features/auth/domain-warning-dialog';
import { EmailEntry } from '@/features/auth/email-entry';
import { cancelOneTap } from '@/features/auth/one-tap';
import { InstallAppButton } from '@/features/pwa/install-app-button';

export function CadastroGate({ children }: { children: ReactNode }) {
  const {
    user,
    me,
    isLoading,
    isGoogleConfigured,
    oneTapFallback,
    rejectedEmail,
    error,
    promptGoogle,
    exchangeWorkspaceTicket,
    signOut,
  } = useAuth();
  const barButtonRef = useRef<HTMLDivElement>(null);
  const dialogButtonRef = useRef<HTMLDivElement>(null);
  const ticketConsumedRef = useRef(false);
  const needsGoogle = isGoogleConfigured && !isLoading && !user;

  useEffect(() => {
    if (ticketConsumedRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const ticket = params.get('ticket');
    if (!ticket) return;
    ticketConsumedRef.current = true;
    params.delete('ticket');
    const cleanSearch = params.toString();
    const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);
    void exchangeWorkspaceTicket(ticket);
  }, [exchangeWorkspaceTicket]);

  useEffect(() => {
    if (!needsGoogle) return;
    const target = rejectedEmail !== null ? dialogButtonRef.current : barButtonRef.current;
    const controller = new AbortController();
    void promptGoogle(target, { signal: controller.signal });
    return () => {
      controller.abort();
      cancelOneTap();
    };
  }, [needsGoogle, rejectedEmail, promptGoogle]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <InstitutionalLogo className="w-44 max-w-full sm:w-52" />
          <span className="hidden items-center border-l border-line pl-3 text-sm font-semibold text-brand sm:inline-flex">
            Cadastro PCSS
          </span>
        </div>
        <div className="flex items-center gap-3">
          <InstallAppButton compact />
          {user && me ? (
            <Link to="/minhas-solicitacoes" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              Minhas solicitações
            </Link>
          ) : null}
        </div>
      </header>

      <Card id="conta-solicitante" className="bg-surface-muted p-4 sm:p-5">
        {user && me ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium wrap-anywhere text-ink">{user.email}</p>
              <p className="text-xs text-muted">Conta institucional reconhecida automaticamente</p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void signOut()}
            >
              Alternar conta
            </Button>
          </div>
        ) : isGoogleConfigured ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5 text-sm">
              <p className="font-medium text-ink">
                {isLoading || !oneTapFallback
                  ? 'Reconhecendo sua conta @prefeitura.rio…'
                  : 'Confirme sua conta @prefeitura.rio para enviar'}
              </p>
              <p className="text-xs text-muted">
                Você já pode preencher o formulário abaixo enquanto confirmamos seu e-mail institucional.
              </p>
              {error && rejectedEmail === null && !isLoading ? (
                <p role="alert" className="pt-1 text-xs font-medium text-error">{error}</p>
              ) : null}
            </div>
            {rejectedEmail === null && !isLoading ? (
              <div ref={barButtonRef} className="shrink-0" />
            ) : null}
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-muted">
              Informe seu e-mail <strong>@prefeitura.rio</strong> para enviar a solicitação:
            </p>
            <EmailEntry />
          </div>
        )}
      </Card>

      {children}

      {rejectedEmail !== null ? (
        <DomainWarningDialog
          email={rejectedEmail || null}
          googleButtonRef={isGoogleConfigured ? dialogButtonRef : undefined}
        />
      ) : null}
    </div>
  );
}
