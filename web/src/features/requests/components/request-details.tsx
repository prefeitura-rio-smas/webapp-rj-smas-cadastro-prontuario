import { useEffect, useRef, useState, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { formatBirthDate } from '@/features/requests/birth-date';
import { isValidPhone, phoneDigits } from '@/features/requests/contact';
import { cpfDigits } from '@/features/requests/cpf';
import type { RequestRecord } from '@/types/api';

type DetailField = [label: string, value: string | null | undefined];

function copyableValue(value: DetailField[1]) {
  const text = value?.trim();
  return text && !/^(?:não informad[oa]|não preenchid[oa]|[-–—])$/i.test(text) ? text : undefined;
}

function DetailGroup({ title, fields, onCopy, copyControls }: {
  title: string;
  fields: DetailField[];
  onCopy?: (value: string, label: string) => void;
  copyControls?: ReactNode;
}) {
  const available = fields.filter(([, value]) => value?.trim());
  if (!available.length) return null;

  return (
    <section className="space-y-2 border-t border-line pt-3">
      <h4 className="text-sm font-semibold text-brand">{title}</h4>
      {copyControls}
      <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {available.map(([label, value], index) => {
          const text = copyableValue(value);
          return (
            <div key={`${label}-${index}`} className="min-w-0">
              <dt className="text-xs font-medium text-muted">{label}</dt>
              <dd className="mt-0.5 flex flex-wrap items-center gap-x-2 wrap-anywhere text-ink">
                <span className="min-w-0 whitespace-pre-wrap">{value}</span>
                {onCopy && text && (
                  <Button variant="ghost" size="sm" className="px-2 text-brand" aria-label={`Copiar ${label}`}
                    onClick={() => onCopy(text, label)}>
                    Copiar
                  </Button>
                )}
              </dd>
            </div>
          );
        })}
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
  const [copyStatus, setCopyStatus] = useState<{ attempt: number; message: string; fallback?: string }>();
  const copyAttempt = useRef(0);
  const manualCopy = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (expanded && copyStatus?.fallback) {
      manualCopy.current?.focus();
      manualCopy.current?.select();
    }
  }, [expanded, copyStatus]);

  useEffect(() => {
    if (expanded) return;
    // The timer also handles a close when the transition is skipped or interrupted.
    const timer = window.setTimeout(() => onClose(request.id), 220);
    return () => window.clearTimeout(timer);
  }, [expanded, onClose, request.id]);

  async function copy(value: string, label?: string) {
    const attempt = ++copyAttempt.current;
    try {
      await navigator.clipboard.writeText(value);
      if (attempt === copyAttempt.current) {
        setCopyStatus({
          attempt,
          message: label ? `O valor de “${label}” foi copiado.` : 'Dados de identificação copiados.',
        });
      }
    } catch {
      if (attempt === copyAttempt.current) {
        setCopyStatus({
          attempt,
          message: 'A área de transferência está indisponível. Copie o texto selecionado.',
          fallback: value,
        });
      }
    }
  }

  const cpf = request.cpf?.trim();
  const phone = request.telefone;
  const groups: { title: string; fields: DetailField[]; copyable?: boolean }[] = tracking ? [{
    title: 'Acompanhamento',
    fields: [
      ['Tipo de profissional', request.professional_type_nome],
      ['E-mail enviado', request.email_enviado],
    ],
  }] : [
    { title: 'Solicitação e vínculo', fields: [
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
    ] },
    { title: 'Identificação e contato', copyable: true, fields: [
      ['Nome completo', request.nome_completo],
      ['Nome social', request.nome_social],
      ['CPF', cpf && /^[0-9.\s-]+$/.test(cpf) ? cpfDigits(cpf) || cpf : cpf || 'Não informado'],
      ['E-mail profissional', request.email],
      ['Telefone', phone && isValidPhone(phone) ? phoneDigits(phone, { allowBareCountryCode: true }) : phone],
      ['Data de nascimento', request.data_nascimento && formatBirthDate(request.data_nascimento)],
      ['Sexo biológico', request.sexo_biologico],
      ['Identidade de gênero', request.identidade_genero],
    ] },
    { title: 'Responsáveis', fields: [
      ['Responsável pelo preenchimento', request.responsavel_preenchimento],
      ['Nome do responsável pelo preenchimento', request.nome_responsavel_preenchimento],
    ] },
    { title: 'Respostas adicionais', fields: (request.respostas_extras ?? []).map(({ label, value }) =>
      [label, Array.isArray(value) ? value.map(copyableValue).filter(Boolean).join(', ') : value?.toString()],
    ) },
    { title: 'Declaração', fields: [
      ['Declaração de ciência', request.declaracao_consentimento ? 'Aceita' : undefined],
    ] },
  ];
  const identification = groups.find(({ copyable }) => copyable);
  const identificationText = identification?.fields.flatMap(([label, value]) => {
    const text = copyableValue(value);
    return text ? [`${label}: ${text}`.replace(/[\r\n\u2028\u2029]+/g, ' ')] : [];
  }).join('\n');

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
                {groups.map(({ title, fields, copyable }) => (
                  <DetailGroup key={title} title={title} fields={fields} onCopy={copyable ? copy : undefined}
                    copyControls={copyable && identificationText ? (
                      <>
                        <Button variant="outline" size="sm" onClick={() => void copy(identificationText)}>
                          Copiar identificação
                        </Button>
                        <div role="status" className="text-sm text-ink">
                          {copyStatus && <span key={copyStatus.attempt}>{copyStatus.message}</span>}
                        </div>
                        {copyStatus?.fallback && (
                          <textarea ref={manualCopy} aria-label="Texto para copiar" readOnly value={copyStatus.fallback} rows={5}
                            className="my-2 w-full rounded-lg border border-control bg-surface p-2 text-ink" />
                        )}
                      </>
                    ) : undefined} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </td>
    </tr>
  );
}
