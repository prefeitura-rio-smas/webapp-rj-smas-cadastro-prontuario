import { AlertTriangle } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatBirthDate } from '@/features/requests/birth-date';
import { isValidPhone, phoneDigits } from '@/features/requests/contact';
import { cpfDigits } from '@/features/requests/cpf';
import { statusLabels } from '@/features/requests/status-labels';
import { apiFetch } from '@/lib/api-client';
import type { RequestDuplicate, RequestEvent, RequestRecord, RequestStatus } from '@/types/api';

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

export function RequestDetails({ request, tracking, expanded, id, onClose, token, canEditObs, onSaveObs }: {
  request: RequestRecord;
  tracking: boolean;
  expanded: boolean;
  id: string;
  onClose: (id: number) => void;
  token?: string | null;
  canEditObs?: boolean;
  onSaveObs?: (requestId: number, status: RequestStatus, obs: string) => void;
}) {
  const [copyStatus, setCopyStatus] = useState<{ attempt: number; message: string; fallback?: string }>();
  const [events, setEvents] = useState<RequestEvent[] | null>(null);
  const [obsDraft, setObsDraft] = useState(request.obs ?? '');
  const [obsSaved, setObsSaved] = useState(false);
  const copyAttempt = useRef(0);
  const manualCopy = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setObsDraft(request.obs ?? '');
  }, [request.obs]);

  useEffect(() => {
    if (!expanded || !token) return;
    let active = true;
    void apiFetch<RequestEvent[]>(`/requests/${request.id}/events`, { token })
      .then((data) => {
        if (active) setEvents(data);
      })
      .catch(() => {
        if (active) setEvents([]);
      });
    return () => {
      active = false;
    };
  }, [expanded, token, request.id, request.updated_at]);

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
      ['Observação', request.obs],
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
              {!tracking && request.duplicidades && request.duplicidades.length > 0 && (
                <section
                  aria-label="Possível duplicidade detectada"
                  className="mb-4 space-y-2 rounded-lg border border-warning-line bg-warning-soft p-3 text-xs text-warning"
                >
                  <h4 className="flex items-center gap-1.5 text-sm font-semibold">
                    <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                    Possível duplicidade detectada
                  </h4>
                  <ul className="space-y-1">
                    {request.duplicidades.map((item) => (
                      <li key={item.id} className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-semibold">{item.protocolo}</span>
                        <span>({statusLabels[item.status]})</span>
                        <span>· {duplicateReasonLabel[item.motivo]}</span>
                        <span>· {item.org_nome}</span>
                        <span>· {formatEventDate(item.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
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
                {!tracking && canEditObs && onSaveObs && (
                  <section className="space-y-2 border-t border-line pt-3">
                    <h4 className="text-sm font-semibold text-brand">Observação interna</h4>
                    <form
                      onSubmit={(event: FormEvent) => {
                        event.preventDefault();
                        onSaveObs(request.id, request.status, obsDraft.trim());
                        setObsSaved(true);
                      }}
                      className="flex flex-wrap items-end gap-2"
                    >
                      <div className="min-w-56 flex-1 space-y-1">
                        <Label htmlFor={`obs-${request.id}`}>Nota de atendimento ou conclusão</Label>
                        <Input
                          id={`obs-${request.id}`}
                          placeholder="Ex.: conta criada no PCSS, aguardando confirmação…"
                          value={obsDraft}
                          onChange={(event) => {
                            setObsDraft(event.target.value);
                            setObsSaved(false);
                          }}
                        />
                      </div>
                      <Button type="submit" size="sm" variant="outline">
                        Salvar observação
                      </Button>
                      {obsSaved && <span role="status" className="text-xs font-medium text-success">Observação enviada.</span>}
                    </form>
                  </section>
                )}
                {events && events.length > 0 && (
                  <section className="space-y-2 border-t border-line pt-3">
                    <h4 className="text-sm font-semibold text-brand">Histórico de alterações</h4>
                    <ul className="space-y-1.5 text-xs text-muted">
                      {events.map((event) => (
                        <li key={event.id} className="flex flex-wrap items-baseline gap-x-2">
                          <span className="font-medium text-ink">
                            {formatEventSummary(event)}
                          </span>
                          {event.actor_email && <span>por {event.actor_email}</span>}
                          <span>· {formatEventDate(event.created_at)}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </div>
          </div>
        </div>
      </td>
    </tr>
  );
}

const duplicateReasonLabel: Record<RequestDuplicate['motivo'], string> = {
  cpf: 'Mesmo CPF',
  email: 'Mesmo e-mail',
  cpf_e_email: 'Mesmo CPF e e-mail',
};

const eventDateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function formatEventDate(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : eventDateFormatter.format(parsed);
}

function parseEventJson(raw: string | null): { status?: string; obs?: string | null } | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { status?: string; obs?: string | null };
  } catch {
    return null;
  }
}

function formatEventSummary(event: RequestEvent): string {
  const before = parseEventJson(event.antes);
  const after = parseEventJson(event.depois);
  if (before?.status && after?.status) {
    const transition = before.status === after.status
      ? `Observação atualizada (${after.status})`
      : `${before.status} → ${after.status}`;
    return after.obs ? `${transition} — "${after.obs}"` : transition;
  }
  return event.tipo;
}
