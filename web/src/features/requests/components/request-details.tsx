import { useEffect } from 'react';

import type { RequestRecord } from '@/types/api';

type DetailField = [label: string, value: string | null | undefined];

function DetailGroup({ title, fields }: { title: string; fields: DetailField[] }) {
  const available = fields.filter(([, value]) => value?.trim());
  if (!available.length) return null;

  return (
    <section className="space-y-2 border-t border-line pt-3">
      <h4 className="text-sm font-semibold text-brand">{title}</h4>
      <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {available.map(([label, value], index) => (
          <div key={`${label}-${index}`} className="min-w-0">
            <dt className="text-xs font-medium text-muted">{label}</dt>
            <dd className="mt-0.5 wrap-anywhere text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function RequestDetails({ request, tracking, expanded, id, onClose }: {
  request: RequestRecord;
  tracking: boolean;
  expanded: boolean;
  id: string;
  onClose: (id: number) => void;
}) {
  useEffect(() => {
    if (expanded) return;
    // The timer also handles a close when the transition is skipped or interrupted.
    const timer = window.setTimeout(() => onClose(request.id), 220);
    return () => window.clearTimeout(timer);
  }, [expanded, onClose, request.id]);

  return (
    <tr id={id} role="row" aria-hidden={expanded ? undefined : true} inert={!expanded}
      className="block lg:table-row">
      <td role="cell" colSpan={5} className="block p-0 lg:table-cell">
        <div className="request-details" data-expanded={expanded}
          onTransitionEnd={(event) => {
            if (!expanded && event.target === event.currentTarget && event.propertyName === 'grid-template-rows') {
              onClose(request.id);
            }
          }}>
          <div className="min-h-0 overflow-hidden">
            <div className="border-t border-line bg-surface-muted p-3 sm:p-4 lg:mx-2 lg:mb-2 lg:rounded-xl lg:border">
              <h3 className="mb-3 font-semibold text-ink">
                {tracking ? 'Detalhes da solicitação' : 'Dados para criar a conta'}
              </h3>
              <div className="space-y-4">
                {tracking ? (
                  <DetailGroup title="Acompanhamento" fields={[
                    ['Tipo de profissional', request.professional_type_nome],
                    ['E-mail enviado', request.email_enviado],
                  ]} />
                ) : (
                  <>
                    <DetailGroup title="Solicitação e vínculo" fields={[
                      ['Órgão', request.org_nome],
                      ['Unidade', request.unit_nome],
                      ['Tipo de profissional', request.professional_type_nome],
                      ['Tipo de conta', request.tipo_conta],
                      ['Tipo de solicitação', request.tipo_solicitacao],
                      ['Matrícula', request.matricula],
                      ['Cargo', request.cargo],
                      ['Função efetiva', request.funcao_efetiva],
                      ['CBO', request.cbo],
                      ['Inscrição no órgão de classe', request.inscricao_orgao_classe],
                    ]} />
                    <DetailGroup title="Identificação e contato" fields={[
                      ['Nome completo', request.nome_completo],
                      ['Nome social', request.nome_social],
                      ['CPF', request.cpf?.trim() ? request.cpf : 'Não informado'],
                      ['E-mail', request.email],
                      ['Telefone', request.telefone],
                      ['Data de nascimento', request.data_nascimento],
                      ['Sexo biológico', request.sexo_biologico],
                      ['Identidade de gênero', request.identidade_genero],
                      ['Responsável pelo preenchimento', request.responsavel_preenchimento],
                      ['Nome do responsável pelo preenchimento', request.nome_responsavel_preenchimento],
                    ]} />
                    <DetailGroup title="Respostas adicionais" fields={
                      (request.respostas_extras ?? []).map(({ label, value }) =>
                        [label, Array.isArray(value) ? value.join(', ') : value?.toString()],
                      )
                    } />
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </td>
    </tr>
  );
}
