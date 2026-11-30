import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { useAuth } from '@/features/auth/auth-provider';
import {
  useAdminProfessionalTypes,
  useAdminUnits,
  useCreateProfessionalType,
  useCreateUnit,
  useUpdateProfessionalType,
  useUpdateUnit,
} from '@/features/catalog/api/queries';
import { useRequests, useUpdateRequestStatus } from '@/features/requests/api/queries';
import type { RequestStatus } from '@/types/api';

export const Route = createFileRoute('/_auth/gestor/orgaos/$orgId')({
  component: GestorOrgDetailPage,
});

const statuses: RequestStatus[] = [
  'PENDENTE',
  'EM_ANDAMENTO',
  'FEITO',
  'JA_EXISTENTE',
  'CANCELADO',
];

function GestorOrgDetailPage() {
  const { orgId: rawOrgId } = Route.useParams();
  const orgId = Number(rawOrgId);
  const { token, me } = useAuth();
  const org = me?.orgs.find((item) => item.id === orgId);
  const isAdmin = me?.role === 'admin';

  const units = useAdminUnits(token, orgId);
  const types = useAdminProfessionalTypes(token, orgId);
  const requests = useRequests(token);

  const createUnit = useCreateUnit(token, orgId);
  const updateUnit = useUpdateUnit(token, orgId);
  const createType = useCreateProfessionalType(token, orgId);
  const updateType = useUpdateProfessionalType(token, orgId);
  const updateStatus = useUpdateRequestStatus(token);

  const [unitName, setUnitName] = useState('');
  const [typeName, setTypeName] = useState('');

  if (!org && !isAdmin) {
    return (
      <Card>
        <CardContent className="text-sm text-slate-600">
          Você não é gestor deste órgão.
        </CardContent>
      </Card>
    );
  }

  const orgRequests = (requests.data ?? []).filter((request) => request.org_id === orgId);

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{org?.nome ?? `Órgão #${orgId}`}</CardTitle>
          <CardDescription>Unidades e tipos de profissional deste órgão.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Unidades</h2>
            <form
              className="flex items-end gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                await createUnit.mutateAsync({ nome: unitName.trim() });
                setUnitName('');
              }}
            >
              <div className="flex flex-1 flex-col gap-1">
                <Label htmlFor="unit">Nova unidade</Label>
                <Input
                  id="unit"
                  value={unitName}
                  onChange={(event) => setUnitName(event.target.value)}
                  required
                />
              </div>
              <Button type="submit" disabled={createUnit.isPending}>
                Adicionar
              </Button>
            </form>
            {createUnit.isError ? (
              <p className="text-sm text-red-700">{createUnit.error.message}</p>
            ) : null}
            <ul className="divide-y divide-slate-100">
              {(units.data ?? []).map((unit) => (
                <li key={unit.id} className="flex items-center justify-between gap-3 py-2">
                  <span className={unit.ativo ? 'text-sm text-slate-800' : 'text-sm text-slate-400'}>
                    {unit.nome}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      void updateUnit.mutateAsync({ unitId: unit.id, body: { ativo: !unit.ativo } })
                    }
                  >
                    {unit.ativo ? 'Desativar' : 'Ativar'}
                  </Button>
                </li>
              ))}
              {(units.data ?? []).length === 0 ? (
                <li className="py-2 text-sm text-slate-600">Nenhuma unidade.</li>
              ) : null}
            </ul>
          </div>

          <div className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold text-slate-900">Tipos de profissional</h2>
            <form
              className="flex items-end gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                await createType.mutateAsync({ nome: typeName.trim() });
                setTypeName('');
              }}
            >
              <div className="flex flex-1 flex-col gap-1">
                <Label htmlFor="type">Novo tipo</Label>
                <Input
                  id="type"
                  value={typeName}
                  onChange={(event) => setTypeName(event.target.value)}
                  required
                />
              </div>
              <Button type="submit" disabled={createType.isPending}>
                Adicionar
              </Button>
            </form>
            {createType.isError ? (
              <p className="text-sm text-red-700">{createType.error.message}</p>
            ) : null}
            <ul className="divide-y divide-slate-100">
              {(types.data ?? []).map((type) => (
                <li key={type.id} className="flex items-center justify-between gap-3 py-2">
                  <span className={type.ativo ? 'text-sm text-slate-800' : 'text-sm text-slate-400'}>
                    {type.nome}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      void updateType.mutateAsync({ typeId: type.id, body: { ativo: !type.ativo } })
                    }
                  >
                    {type.ativo ? 'Desativar' : 'Ativar'}
                  </Button>
                </li>
              ))}
              {(types.data ?? []).length === 0 ? (
                <li className="py-2 text-sm text-slate-600">Nenhum tipo.</li>
              ) : null}
            </ul>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Solicitações do órgão</CardTitle>
        </CardHeader>
        <CardContent>
          {updateStatus.isError ? (
            <p className="mb-2 text-sm text-red-700">{updateStatus.error.message}</p>
          ) : null}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Protocolo</th>
                  <th className="py-2 pr-4">Unidade</th>
                  <th className="py-2 pr-4">Profissional</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orgRequests.map((request) => (
                  <tr key={request.id}>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-600">
                      {request.protocolo}
                    </td>
                    <td className="py-3 pr-4">{request.unit_nome}</td>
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
                {orgRequests.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-3 text-sm text-slate-600">
                      Nenhuma solicitação deste órgão.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
