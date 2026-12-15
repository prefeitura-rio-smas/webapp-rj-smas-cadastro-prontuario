import { Download, History, ShieldCheck, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { auditStatusLabel, formatAuditDate, type AuditField, type describeAuditEvent } from '@/features/admin/audit';
import { cn } from '@/lib/utils';
import type { ExportAuditRecord } from '@/types/api';

const countFormatter = new Intl.NumberFormat('pt-BR');

function RecordFields({ title, fields, columns = false }: { title?: string; fields: AuditField[]; columns?: boolean }) {
  return (
    <div className="min-w-0 space-y-3 rounded-lg bg-surface-muted p-3 sm:p-4">
      {title && <h4 className="font-semibold text-brand">{title}</h4>}
      <dl className={cn('grid gap-3', columns && 'sm:grid-cols-2 lg:grid-cols-3')}>
        {fields.map(([label, value]) => (
          <div className="min-w-0" key={label}>
            <dt className="text-xs font-medium text-muted">{label}</dt>
            <dd className="mt-0.5 wrap-anywhere whitespace-pre-wrap text-sm text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function AuditRecord({ title, context, date, icon: Icon, detailsLabel, children }: {
  title: string;
  context: ReactNode;
  date: string;
  icon: LucideIcon;
  detailsLabel: string;
  children: ReactNode;
}) {
  return (
    <li className="min-w-0 rounded-xl border border-line bg-surface">
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <Icon className="size-10 shrink-0 rounded-lg bg-brand-soft p-2.5 text-brand" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <h3 className="wrap-anywhere font-semibold text-ink">{title}</h3>
            <p className="wrap-anywhere text-sm text-muted">{context}</p>
          </div>
        </div>
        <time dateTime={date} title={date} className="shrink-0 text-xs tabular-nums text-muted sm:pt-1">
          {formatAuditDate(date)}
        </time>
      </div>
      <details className="border-t border-line">
        <summary className="cursor-pointer rounded-b-xl px-4 py-3 text-sm font-semibold text-brand hover:bg-surface-muted">
          {detailsLabel}
        </summary>
        <div className="grid gap-3 px-4 pb-4">{children}</div>
      </details>
    </li>
  );
}

export function AuditEventCard({ event }: { event: ReturnType<typeof describeAuditEvent> }) {
  const icon = event.tipo === 'lgpd_anonymize' ? ShieldCheck : History;
  const hasBefore = event.beforeFields.length > 0;
  const hasAfter = event.afterFields.length > 0;
  return (
    <AuditRecord title={event.title} date={event.created_at} icon={icon} detailsLabel="Detalhes do evento"
      context={<><strong className="font-semibold text-brand">{event.protocolo}</strong> · {event.org_nome} · {event.actor_email || 'Autor não registrado'}</>}>
      {(hasBefore || hasAfter) && (
        <div className={cn('grid gap-3', hasBefore && hasAfter && 'sm:grid-cols-2')}>
          {hasBefore && <RecordFields title="Antes" fields={event.beforeFields} />}
          {hasAfter && (
            <RecordFields title={event.tipo === 'criada' ? 'Dados registrados' : 'Depois'} fields={event.afterFields} columns={!hasBefore} />
          )}
        </div>
      )}
      <RecordFields title="Registro" columns fields={[
        ['Origem', event.source], ['ID do evento', String(event.id)], ['ID da solicitação', String(event.request_id)],
      ]} />
    </AuditRecord>
  );
}

export function AuditExportCard({ item, orgName }: { item: ExportAuditRecord; orgName: string }) {
  const records = countFormatter.format(item.record_count);
  return (
    <AuditRecord title={'Exportação ' + item.export_format.toUpperCase()} date={item.created_at} icon={Download}
      detailsLabel="Filtros da exportação"
      context={<>{item.actor_email} · {records} {item.record_count === 1 ? 'registro' : 'registros'} · {orgName}</>}>
      <RecordFields columns fields={[
        ['Órgão', orgName],
        ['Status', auditStatusLabel(item.status_filter) || 'Todos os status'],
        ['Data inicial', item.since_filter ? formatAuditDate(item.since_filter) : 'Sem data inicial'],
        ['Data final', item.until_filter ? formatAuditDate(item.until_filter) : 'Sem data final'],
        ['ID da exportação', String(item.id)],
      ]} />
    </AuditRecord>
  );
}
