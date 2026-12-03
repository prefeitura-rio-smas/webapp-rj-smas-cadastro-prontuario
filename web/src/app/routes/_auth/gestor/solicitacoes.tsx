import { createFileRoute } from '@tanstack/react-router';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-provider';
import { useRequests, useUpdateRequestStatus } from '@/features/requests/api/queries';
import { RequestsTable } from '@/features/requests/components/requests-table';

export const Route = createFileRoute('/_auth/gestor/solicitacoes')({
  component: GestorRequestsPage,
});

function GestorRequestsPage() {
  const { token } = useAuth();
  const requests = useRequests(token);
  const updateStatus = useUpdateRequestStatus(token);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Solicitações dos meus órgãos</CardTitle>
      </CardHeader>
      <CardContent>
        {requests.isLoading ? <Spinner /> : null}
        {requests.isError ? (
          <p className="text-sm text-red-700">Falha ao carregar: {requests.error.message}</p>
        ) : null}
        {updateStatus.isError ? (
          <p className="mb-2 text-sm text-red-700">{updateStatus.error.message}</p>
        ) : null}
        <RequestsTable
          requests={requests.data ?? []}
          onStatusChange={(requestId, status) => updateStatus.mutate({ requestId, status })}
        />
      </CardContent>
    </Card>
  );
}
