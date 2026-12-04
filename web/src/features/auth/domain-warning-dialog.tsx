import { useEffect, useRef, type RefObject } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-provider';

export function DomainWarningDialog({
  email,
  googleButtonRef,
}: {
  email?: string | null;
  googleButtonRef?: RefObject<HTMLDivElement | null>;
}) {
  const { isGoogleConfigured, clearRejection } = useAuth();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panel.current?.focus();
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <Card
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dominio-titulo"
        aria-describedby="dominio-texto"
        className="w-full max-w-md space-y-4 p-6 text-left"
      >
        <div ref={panel} tabIndex={-1} className="space-y-3 outline-none">
          <h2 id="dominio-titulo" className="text-xl font-bold text-brand">
            Use uma conta @prefeitura.rio
          </h2>
          <p id="dominio-texto" className="text-sm leading-relaxed text-muted">
            {email ? (
              <>
                A conta <strong>{email}</strong> não é uma conta oficial da Prefeitura.{' '}
              </>
            ) : null}
            Abra esta página com um e-mail <strong>@prefeitura.rio</strong> para preencher o cadastro.
          </p>
        </div>
        {isGoogleConfigured && googleButtonRef ? (
          <div className="space-y-2">
            <p className="text-xs text-muted">Escolha sua conta oficial do Google abaixo:</p>
            <div ref={googleButtonRef} className="flex justify-center" />
          </div>
        ) : (
          <Button className="w-full" onClick={clearRejection}>
            Tentar com outro e-mail
          </Button>
        )}
      </Card>
    </div>
  );
}
