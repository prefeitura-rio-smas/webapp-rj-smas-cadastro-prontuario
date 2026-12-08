import { createFileRoute, Link, useLocation } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';

import { PageHeading } from '@/components/page-heading';
import { Card, CardContent } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-provider';
import { AuthGateMessage } from '@/features/auth/require-role';
import { useRequests, useRequestStatusActions } from '@/features/requests/api/queries';
import { RequestsTable } from '@/features/requests/components/requests-table';

export const Route = createFileRoute('/_auth/minhas-solicitacoes')({
  component: RequestsPage,
});

function RequestsPage() {
  const { user, me, token, isLoading, error, canSignIn } = useAuth();
  const requests = useRequests(token, { enabled: Boolean(token) });
  const actions = useRequestStatusActions(token);
  const submittedProtocol = useLocation({ select: (location) => location.state.submittedProtocol });
  const confirmation = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (submittedProtocol) confirmation.current?.focus();
  }, [submittedProtocol]);

  if (isLoading || !user || !me) {
    return <AuthGateMessage loading={isLoading} error={error} canSignIn={canSignIn} />;
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeading
        title="Minhas solicitações"
        description="Acompanhe o protocolo e o status das solicitações disponíveis para seu perfil."
      />

      {submittedProtocol && (
        <div ref={confirmation} tabIndex={-1} role="status"
          className="rounded-xl border border-success-line bg-success-soft p-4 text-success">
          <h2 className="font-semibold">Solicitação enviada</h2>
          <p className="mt-1 text-sm">Protocolo <strong>{submittedProtocol}</strong></p>
        </div>
      )}

      <Card className="border-0 bg-transparent shadow-none lg:border lg:bg-surface lg:shadow-sm">
        <CardContent className="p-0 sm:p-0 lg:p-6">
          {requests.isLoading && <Spinner label="Carregando solicitações…" />}
          {requests.isError && (
            <p role="alert" className="text-sm text-error">
              Não foi possível carregar as solicitações. {requests.error.message}
            </p>
          )}
          {requests.data?.length === 0 && (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm text-muted">Nenhuma solicitação encontrada.</p>
              <Link to="/cadastro" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand underline">
                Fazer a primeira solicitação
              </Link>
            </div>
          )}
          {requests.data && requests.data.length > 0 && (
            <RequestsTable {...actions} requests={requests.data} tracking highlightProtocol={submittedProtocol} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
