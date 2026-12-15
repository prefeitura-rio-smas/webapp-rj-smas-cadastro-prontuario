import { Copy } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { formatBirthDate } from '@/features/requests/birth-date';
import { isValidPhone, phoneDigits } from '@/features/requests/contact';
import { cpfDigits } from '@/features/requests/cpf';
import { statusLabels } from '@/features/requests/status-labels';
import { apiFetch } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import type { RequestEvent, RequestRecord, RequestStatus } from '@/types/api';

type DetailField = [label: string, value: string | null | undefined];

const sectionClass = 'min-w-0 rounded-xl border border-line bg-surface';
const sectionHeadingClass = 'flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3';

function copyableValue(value: DetailField[1]) {
  const text = value?.trim();
  return text && !/^(?:não informad[oa]|não preenchid[oa]|[-–—])$/i.test(text) ? text : undefined;
}

function DetailGroup({ title, fields, onCopy, action, children }: {
  title: string;
  fields: DetailField[];
  onCopy?: (value: string, label: string) => void;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const available = fields.filter(([, value]) => value?.trim());
  if (!available.length) return null;

  return (
    <section className={sectionClass}>
      <header className={sectionHeadingClass}>
        <h4 className="font-semibold text-brand">{title}</h4>
        {action}
      </header>
      {children}
      <dl className="grid gap-x-5 gap-y-4 p-4 sm:grid-cols-2">
        {available.map(([label, value], index) => {
          const text = copyableValue(value);
          return (
            <div key={`${label}-${index}`} className="relative min-w-0 rounded-lg bg-surface-muted px-3 py-2.5">
              <dt className={cn('text-xs font-medium text-muted', onCopy && text && 'pr-8')}>{label}</dt>
              <dd className={cn('mt-1 wrap-anywhere whitespace-pre-wrap font-medium text-ink', onCopy && text && 'pr-8')}>
                {value}
                {onCopy && text && (
                  <Button variant="ghost" size="sm" className="absolute top-1 right-1 h-9 min-h-0 w-9 p-0 text-brand"
                    aria-label={`Copiar ${label}`} title={`Copiar ${label}`}
                    onClick={() => onCopy(text, label)}>
                    <Copy className="size-4" aria-hidden="true" />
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

export function RequestDetails({ request, tracking, expanded, id, onClose, token, canEditObs, onSaveObs, updating, observationError, onAnonymize }: {
  request: RequestRecord;
  tracking: boolean;
  expanded: boolean;
  id: string;
  onClose: (id: number) => void;
  token?: string | null;
  canEditObs?: boolean;
  onSaveObs?: (requestId: number, status: RequestStatus, obs: string, onSuccess: () => void) => void;
  updating: boolean;
  observationError?: Error | null;
  onAnonymize?: (requestId: number) => void;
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
    { title: 'Responsáveis', fields: [
      ['Responsável pelo preenchimento', request.responsavel_preenchimento],
      ['Nome do responsável pelo preenchimento', request.nome_responsavel_preenchimento],
    ] },
    { title: 'Respostas adicionais', fields: (request.respostas_extras ?? []).map(({ label, value }) =>
      [label, Array.isArray(value) ? value.map(copyableValue).filter(Boolean).join(', ') : value?.toString()],
    ) },
  ];
  const identification = groups.find(({ copyable }) => copyable);
  const identificationText = identification?.fields.flatMap(([label, value]) => {
    const text = copyableValue(value);
    return text ? [`${label}: ${text}`.replace(/[\r\n\u2028\u2029]+/g, ' ')] : [];
  }).join('\n');
  const saveObservation = !tracking && canEditObs ? onSaveObs : undefined;
  const observation = tracking ? null : request.obs?.trim();
  const showHistory = Boolean(events?.length);
  const showConsent = !tracking && request.declaracao_consentimento;
  const showObservation = saveObservation || observation || observationError;
  const showSidebar = showObservation || showHistory || showConsent;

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
              <header className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="text-base font-semibold text-ink">Detalhes da solicitação</h3>
                <p className="text-sm font-medium text-muted">{request.protocolo}</p>
              </header>
              <div className={cn('grid items-start gap-4', showSidebar && 'xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]')}>
                <div className="grid min-w-0 gap-4">
                  {groups.map(({ title, fields, copyable }) => (
                    <DetailGroup key={title} title={title} fields={fields} onCopy={copyable ? copy : undefined}
                      action={copyable && identificationText && (
                        <Button variant="outline" size="sm" onClick={() => void copy(identificationText)}>
                          <Copy className="size-4" aria-hidden="true" />
                          Copiar identificação
                        </Button>
                      )}>
                      {copyable && identificationText && (
                        <>
                          <div role="status" className="text-sm text-ink">
                            {copyStatus && <p key={copyStatus.attempt} className="px-4 pt-3">{copyStatus.message}</p>}
                          </div>
                          {copyStatus?.fallback && (
                            <div className="px-4 pt-3">
                              <textarea ref={manualCopy} aria-label="Texto para copiar" readOnly value={copyStatus.fallback} rows={5}
                                className="w-full rounded-lg border border-control bg-surface p-2 text-ink" />
                            </div>
                          )}
                        </>
                      )}
                    </DetailGroup>
                  ))}
                </div>
                {showSidebar && (
                  <div className="grid min-w-0 gap-4">
                    {showObservation && (
                      <section className={sectionClass}>
                        <header className={sectionHeadingClass}>
                          <h4 className="font-semibold text-brand">Observação interna</h4>
                        </header>
                        {observationError && (
                          <p role="alert" className="mx-4 mt-4 rounded-lg bg-error-soft p-3 text-error">
                            Não foi possível salvar a observação. {observationError.message}
                          </p>
                        )}
                        {saveObservation ? (
                          <form
                            onSubmit={(event: FormEvent) => {
                              event.preventDefault();
                              setObsSaved(false);
                              saveObservation(request.id, request.status, obsDraft.trim(), () => setObsSaved(true));
                            }}
                            className="space-y-2 p-4"
                          >
                            <Label htmlFor={`${id}-obs`}>Nota de atendimento ou conclusão</Label>
                            <textarea
                              id={`${id}-obs`}
                              placeholder="Ex.: conta criada no PCSS, aguardando confirmação…"
                              rows={3}
                              maxLength={2000}
                              value={obsDraft}
                              readOnly={updating}
                              onChange={(event) => {
                                setObsDraft(event.target.value);
                                setObsSaved(false);
                              }}
                              className="w-full resize-y rounded-lg border border-control bg-surface px-3 py-2 text-base text-ink placeholder:text-subtle sm:text-sm"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <Button type="submit" size="sm" disabled={updating}>Salvar observação</Button>
                              {obsSaved && <span role="status" className="text-sm font-medium text-success">Observação salva.</span>}
                            </div>
                          </form>
                        ) : observation && <p className="wrap-anywhere whitespace-pre-wrap p-4 text-ink">{request.obs}</p>}
                      </section>
                    )}
                    {showHistory && (
                      <section className={sectionClass}>
                        <header className={sectionHeadingClass}>
                          <h4 className="font-semibold text-brand">Histórico de alterações</h4>
                        </header>
                        <ol className="space-y-4 p-4">
                          {events?.map((event) => (
                            <li key={event.id} className="border-l-2 border-control pl-3">
                              <p className="wrap-anywhere font-medium text-ink">{formatEventSummary(event)}</p>
                              <p className="mt-1 wrap-anywhere text-xs text-muted">
                                {formatEventDate(event.created_at)}{event.actor_email && ` · ${event.actor_email}`}
                              </p>
                            </li>
                          ))}
                        </ol>
                      </section>
                    )}
                    {showConsent && <DetailGroup title="Declaração" fields={[['Declaração de ciência', 'Aceita']]} />}
                  </div>
                )}
              </div>
              {!tracking && onAnonymize && request.nome_completo !== '[ANONIMIZADO]' && (
                <section className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                  <p className="text-xs text-muted">
                    LGPD (Art. 18): remove dados pessoais preservando protocolo e histórico estatístico.
                  </p>
                  <Button variant="ghost" size="sm" className="text-error"
                    onClick={() => {
                      if (window.confirm(`Anonimizar definitivamente os dados pessoais da solicitação ${request.protocolo}?`)) {
                        onAnonymize(request.id);
                      }
                    }}>
                    Anonimizar dados (LGPD)
                  </Button>
                </section>
              )}
            </div>
          </div>
        </div>
      </td>
    </tr>
  );
}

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
  if (event.tipo === 'lgpd_anonymize') return 'Dados pessoais anonimizados (LGPD)';
  const before = parseEventJson(event.antes);
  const after = parseEventJson(event.depois);
  if (before?.status && after?.status) {
    const previousLabel = statusLabels[before.status as RequestStatus] ?? before.status;
    const currentLabel = statusLabels[after.status as RequestStatus] ?? after.status;
    const transition = before.status === after.status
      ? `Observação atualizada (${currentLabel})`
      : `${previousLabel} → ${currentLabel}`;
    return after.obs ? `${transition} — "${after.obs}"` : transition;
  }
  return event.tipo;
}
