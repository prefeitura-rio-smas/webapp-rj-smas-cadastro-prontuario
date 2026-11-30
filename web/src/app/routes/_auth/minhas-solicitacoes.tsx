import { createFileRoute, Link } from '@tanstack/react-router';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { StatusBadge } from '@/components/ui/status-badge';
import { useAuth } from '@/features/auth/auth-provider';
import { useRequests } from '@/features/requests/api/queries';

export const Route = createFileRoute('/_auth/minhas-solicitacoes')({
  component: RequestsPage,
});

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
}

function RequestsPage() {
  const { token } = useAuth();
  const requests = useRequests(token);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Solicitações</h1>
        <p className="mt-1 text-sm text-slate-600">
          Acompanhe o protocolo e o status. O processamento é feito pelo gestor na planilha do órgão.
        </p>
      </div>

      {requests.isLoading ? <Spinner /> : null}

      {requests.isError ? (
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
          Não foi possível carregar as solicitações: {requests.error.message}
        </p>
      ) : null}

      {!requests.isLoading && !requests.isError && (requests.data ?? []).length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3">
            <p className="text-sm text-slate-600">Nenhuma solicitação encontrada.</p>
            <Link to="/solicitar" className="text-sm font-medium text-sky-700 hover:underline">
              Fazer a primeira solicitação
            </Link>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4">
        {(requests.data ?? []).map((request) => (
          <Card key={request.id}>
            <CardHeader className="flex-row items-start justify-between gap-4">
              <div>
                <CardTitle className="text-base">{request.nome_completo}</CardTitle>
                <p className="mt-1 text-xs text-slate-500">
                  Protocolo {request.protocolo} · {formatDate(request.created_at)}
                </p>
              </div>
              <StatusBadge status={request.status} />
            </CardHeader>
            <CardContent className="grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
              <p>
                <span className="font-medium">Órgão:</span> {request.org_nome}
              </p>
              <p>
                <span className="font-medium">Unidade:</span> {request.unit_nome}
              </p>
              <p>
                <span className="font-medium">Tipo:</span> {request.professional_type_nome}
              </p>
              <p>
                <span className="font-medium">E-mail:</span> {request.email}
              </p>
              {request.email_enviado ? (
                <p className="sm:col-span-2">
                  <span className="font-medium">E-mail enviado:</span> {request.email_enviado}
                </p>
              ) : null}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
