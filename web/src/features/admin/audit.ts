import { statusLabels } from '@/features/requests/status-labels';
import type { AuditEventRecord, RequestStatus } from '@/types/api';

export const auditEventTypes = {
  criada: 'Criação',
  status: 'Status e observações',
  lgpd_anonymize: 'Anonimização LGPD',
} as const;

export type AuditField = [label: string, value: string | null];

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium' });

export function formatAuditDate(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value.split('-').reverse().join('/');
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatter.format(date);
}

export function auditStatusLabel(value: string | null) {
  return value && Object.hasOwn(statusLabels, value) ? statusLabels[value as RequestStatus] : value;
}

function parseSnapshot(raw: string | null): Record<string, unknown> {
  try {
    const data: unknown = raw ? JSON.parse(raw) : null;
    return data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function describeAuditEvent(event: AuditEventRecord) {
  const { antes, depois, ...metadata } = event;
  const tipo = event.tipo === 'create' ? 'criada' : event.tipo;
  const before = parseSnapshot(antes);
  const after = parseSnapshot(depois);
  const beforeFields: AuditField[] = [];
  const afterFields: AuditField[] = [];
  let title = event.tipo;

  if (tipo === 'criada') {
    title = 'Solicitação criada';
    afterFields.push(
      ['Tipo de solicitação', text(after.tipo_solicitacao)],
      ['Tipo de conta', text(after.tipo_conta)],
      ['Declaração de ciência', typeof after.declaracao_consentimento === 'boolean'
        ? (after.declaracao_consentimento ? 'Aceita' : 'Sem aceite') : null],
    );
  } else if (tipo === 'status' || tipo === 'lgpd_anonymize') {
    const previousStatus = auditStatusLabel(text(before.status));
    const currentStatus = auditStatusLabel(text(after.status));
    beforeFields.push(['Status', previousStatus]);
    afterFields.push(['Status', currentStatus]);

    if (tipo === 'lgpd_anonymize') {
      title = 'Dados pessoais anonimizados (LGPD)';
    } else {
      // O histórico guarda os campos enviados no PATCH. Um valor nulo indica que o campo foi preservado.
      const observation = text(after.obs);
      const mail = text(after.email_enviado);
      if (observation !== null) {
        beforeFields.push(['Observação', text(before.obs) || 'Sem observação']);
        afterFields.push(['Observação', observation || 'Sem observação']);
      }
      if (mail !== null) {
        beforeFields.push(['Marcação de e-mail', text(before.email_enviado) || 'Sem registro']);
        afterFields.push(['Marcação de e-mail', mail || 'Sem registro']);
      }
      title = previousStatus && currentStatus && previousStatus !== currentStatus
        ? `${previousStatus} → ${currentStatus}`
        : observation !== null ? 'Observação atualizada' : 'Atualização de solicitação';
    }
  }

  return {
    ...metadata,
    tipo,
    title,
    source: event.origem === 'form' ? 'Formulário' : event.origem === 'api' ? 'API' : event.origem,
    beforeFields: beforeFields.filter(([, value]) => value !== null),
    afterFields: afterFields.filter(([, value]) => value !== null),
  };
}
