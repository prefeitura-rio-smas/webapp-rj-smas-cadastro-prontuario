import { Fragment, useId, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import type { RequestRecord, RequestStatus } from '@/types/api';

const statuses: RequestStatus[] = [
  'PENDENTE', 'EM_ANDAMENTO', 'FEITO', 'JA_EXISTENTE', 'CANCELADO',
];

function RequestDetails({ request }: { request: RequestRecord }) {
  const fields: [string, string | null | undefined][] = [
    ['Órgão', request.org_nome],
    ['Unidade', request.unit_nome],
    ['Tipo de profissional', request.professional_type_nome],
    ['Tipo de conta', request.tipo_conta],
    ['Tipo de solicitação', request.tipo_solicitacao],
    ['Nome completo', request.nome_completo],
    ['Nome social', request.nome_social],
    ['CPF', request.cpf?.trim() ? request.cpf : 'Não informado'],
    ['E-mail', request.email],
    ['Data de nascimento', request.data_nascimento],
    ['Matrícula', request.matricula],
    ['Cargo', request.cargo],
    ['Função efetiva', request.funcao_efetiva],
    ['Telefone', request.telefone],
    ['CBO', request.cbo],
    ['Inscrição no órgão de classe', request.inscricao_orgao_classe],
    ['Sexo biológico', request.sexo_biologico],
    ['Identidade de gênero', request.identidade_genero],
    ['Responsável pelo preenchimento', request.responsavel_preenchimento],
    ['Nome do responsável pelo preenchimento', request.nome_responsavel_preenchimento],
    ...(request.respostas_extras ?? []).map(({ label, value }): [string, string | undefined] => [
      label, Array.isArray(value) ? value.join(', ') : value?.toString(),
    ]),
  ];

  return (
    <div className="space-y-3 rounded-lg bg-slate-50 p-4">
      <h3 className="font-semibold text-slate-900">Dados para criar a conta</h3>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {fields.filter(([, value]) => value?.trim()).map(([label, value], index) => (
          <div key={`${index}-${label}`} className="min-w-0">
            <dt className="text-xs font-medium text-slate-600">{label}</dt>
            <dd className="break-words text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

interface RequestsTableProps {
  requests: RequestRecord[];
  onStatusChange: (requestId: number, status: RequestStatus) => void;
  showOrg?: boolean;
  emptyMessage?: string;
}

export function RequestsTable({
  requests,
  onStatusChange,
  showOrg = true,
  emptyMessage = 'Nenhuma solicitação.',
}: RequestsTableProps) {
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const tableId = useId();

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th scope="col" className="py-2 pr-4">Protocolo</th>
            <th scope="col" className="py-2 pr-4">{showOrg ? 'Órgão / unidade' : 'Unidade'}</th>
            <th scope="col" className="py-2 pr-4">Profissional</th>
            <th scope="col" className="py-2 pr-4">Status</th>
            <th scope="col" className="py-2">Ações</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {requests.map((request) => {
            const expanded = expandedId === request.id;
            const detailsId = `${tableId}-${request.id}`;
            const detailsLabel = expanded ? 'Fechar detalhes' : 'Ver detalhes';

            return (
              <Fragment key={request.id}>
                <tr>
                  <td className="py-3 pr-4 font-mono text-xs text-slate-600">{request.protocolo}</td>
                  <td className="py-3 pr-4">
                    {showOrg && <p className="font-medium text-slate-800">{request.org_nome}</p>}
                    <p className={showOrg ? 'text-xs text-slate-500' : undefined}>{request.unit_nome}</p>
                  </td>
                  <td className="py-3 pr-4">
                    <p className="font-medium text-slate-800">{request.nome_completo}</p>
                    <p className="text-xs text-slate-500">{request.email}</p>
                  </td>
                  <td className="py-3 pr-4"><StatusBadge status={request.status} /></td>
                  <td className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Select
                        value={request.status}
                        className="h-9 w-44"
                        aria-label={`Status de ${request.protocolo}`}
                        onChange={(event) => onStatusChange(request.id, event.target.value as RequestStatus)}
                      >
                        {statuses.map((status) => <option key={status} value={status}>{status}</option>)}
                      </Select>
                      <Button
                        variant="outline"
                        size="sm"
                        className="whitespace-nowrap"
                        aria-label={`${detailsLabel} de ${request.protocolo}`}
                        aria-expanded={expanded}
                        aria-controls={expanded ? detailsId : undefined}
                        onClick={() => setExpandedId(expanded ? null : request.id)}
                      >
                        {detailsLabel}
                      </Button>
                    </div>
                  </td>
                </tr>
                {expanded && (
                  <tr id={detailsId}>
                    <td colSpan={5} className="pb-3"><RequestDetails request={request} /></td>
                  </tr>
                )}
              </Fragment>
            );
          })}
          {requests.length === 0 && (
            <tr><td colSpan={5} className="py-3 text-sm text-slate-600">{emptyMessage}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
