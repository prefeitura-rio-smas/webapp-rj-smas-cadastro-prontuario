import { createFileRoute } from '@tanstack/react-router';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-provider';
import { useRequests, useUpdateRequestStatus } from '@/features/requests/api/queries';
import type { RequestStatus } from '@/types/api';

export const Route = createFileRoute('/_auth/gestor/solicitacoes')({
  component: GestorRequestsPage,
});

const statuses: RequestStatus[] = [
  'PENDENTE',
  'EM_ANDAMENTO',
  'FEITO',
  'JA_EXISTENTE',
  'CANCELADO',
];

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
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="py-2 pr-4">Protocolo</th>
                <th className="py-2 pr-4">Órgão / unidade</th>
                <th className="py-2 pr-4">Profissional</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(requests.data ?? []).map((request) => (
                <tr key={request.id}>
                  <td className="py-3 pr-4 font-mono text-xs text-slate-600">{request.protocolo}</td>
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-800">{request.org_nome}</p>
                    <p className="text-xs text-slate-500">{request.unit_nome}</p>
                  </td>
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-800">{request.nome_completo}</p>
                    <p className="text-xs text-slate-500">{request.email}</p>
                  </td>
                  <td className="py-3 pr-4">
                    <StatusBadge status={request.status} />
                  </td>
                  <td className="py-3">
                    <Select
                      value={request.status}
                      className="h-9 w-44"
                      onChange={(event) =>
                        void updateStatus.mutateAsync({
                          requestId: request.id,
                          status: event.target.value,
                        })
                      }
                    >
                      {statuses.map((status) => (
                        <option key={status} value={status}>
                          {status}
                        </option>
                      ))}
                    </Select>
                  </td>
                </tr>
              ))}
              {(requests.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-3 text-sm text-slate-600">
                    Nenhuma solicitação.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
