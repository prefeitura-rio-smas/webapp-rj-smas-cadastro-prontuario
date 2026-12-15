import { createFileRoute } from '@tanstack/react-router';
import { Download, History, ShieldCheck } from 'lucide-react';
import { useState } from 'react';

import { PageHeading } from '@/components/page-heading';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { useAuditEvents, useExportAudit } from '@/features/admin/api/queries';
import { useAuth } from '@/features/auth/auth-provider';
import { RequireRole } from '@/features/auth/require-role';
import { cn, normalizeSearch } from '@/lib/utils';
import type { AuditEventRecord } from '@/types/api';

export const Route = createFileRoute('/_auth/admin/auditoria')({
  component: () => (
    <RequireRole roles={['admin']}>
      <AdminAuditPage />
    </RequireRole>
  ),
});

type AuditTab = 'eventos' | 'exportacoes';

const eventTypeLabels: Record<string, string> = {
  criada: 'Criação',
  status: 'Alteração de status',
  lgpd_anonymize: 'Anonimização LGPD',
};

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function formatDate(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : dateFormatter.format(parsed);
}

function parseJson(raw: string | null): { status?: string; obs?: string | null } | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { status?: string; obs?: string | null };
  } catch {
    return null;
  }
}

function describeEvent(event: AuditEventRecord): string {
  if (event.tipo === 'lgpd_anonymize') return 'Dados pessoais anonimizados (LGPD Art. 18)';
  if (event.tipo === 'criada' || event.tipo === 'create') return 'Solicitação criada';
  const before = parseJson(event.antes);
  const after = parseJson(event.depois);
  if (before?.status && after?.status) {
    const transition = before.status === after.status
      ? `Observação atualizada (${after.status})`
      : `${before.status} → ${after.status}`;
    return after.obs ? `${transition} — "${after.obs}"` : transition;
  }
  return eventTypeLabels[event.tipo] ?? event.tipo;
}

function AdminAuditPage() {
  const { token } = useAuth();
  const [tab, setTab] = useState<AuditTab>('eventos');
  const [query, setQuery] = useState('');
  const [eventType, setEventType] = useState('');

  const events = useAuditEvents(token, 200);
  const exportsAudit = useExportAudit(token, 100);

  const search = normalizeSearch(query);

  const visibleEvents = events.data?.filter((event) => (
    (!eventType || event.tipo === eventType)
    && [event.protocolo, event.org_nome, event.actor_email ?? '', describeEvent(event)]
      .some((value) => normalizeSearch(value).includes(search))
  ));

  const visibleExports = exportsAudit.data?.filter((item) => (
    [item.actor_email, item.export_format, item.status_filter ?? '']
      .some((value) => normalizeSearch(value).includes(search))
  ));

  return (
    <div className="flex flex-col gap-6">
      <PageHeading
        title="Auditoria"
        description="Trilha de eventos das solicitações e registro de exportações de dados (LGPD)."
      />

      <div role="group" aria-label="Seções de auditoria" className="grid gap-2 rounded-xl border border-line bg-surface p-2 sm:flex sm:flex-wrap">
        <button
          type="button"
          aria-pressed={tab === 'eventos'}
          onClick={() => setTab('eventos')}
          className={cn(
            'inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors',
            tab === 'eventos' ? 'bg-action text-on-action' : 'text-muted hover:bg-surface-muted hover:text-ink',
          )}
        >
          <History className="size-4" aria-hidden="true" />
          Eventos de solicitações
          {events.data && <span className="text-xs opacity-75">({events.data.length})</span>}
        </button>
        <button
          type="button"
          aria-pressed={tab === 'exportacoes'}
          onClick={() => setTab('exportacoes')}
          className={cn(
            'inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors',
            tab === 'exportacoes' ? 'bg-action text-on-action' : 'text-muted hover:bg-surface-muted hover:text-ink',
          )}
        >
          <Download className="size-4" aria-hidden="true" />
          Exportações (LGPD)
          {exportsAudit.data && <span className="text-xs opacity-75">({exportsAudit.data.length})</span>}
        </button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-brand" aria-hidden="true" />
            {tab === 'eventos' ? 'Histórico de eventos' : 'Registro de exportações CSV / JSON'}
          </CardTitle>
          <CardDescription>
            {tab === 'eventos'
              ? 'Últimos 200 eventos registrados em solicitações (sem exposição de CPF ou telefone).'
              : 'Últimas 100 exportações realizadas por usuários autenticados.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 rounded-xl border border-line bg-surface-muted p-3 sm:p-4 md:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="audit-search">Buscar na auditoria</Label>
              <Input
                id="audit-search"
                type="search"
                placeholder={tab === 'eventos' ? 'Protocolo, autor ou órgão…' : 'E-mail do autor ou formato…'}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            {tab === 'eventos' && (
              <div className="space-y-1">
                <Label htmlFor="audit-type">Tipo de evento</Label>
                <Select
                  id="audit-type"
                  value={eventType}
                  onChange={(event) => setEventType(event.target.value)}
                >
                  <option value="">Todos os tipos</option>
                  {Object.entries(eventTypeLabels).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Select>
              </div>
            )}
          </div>

          {tab === 'eventos' ? (
            <>
              {events.isLoading && <Spinner label="Carregando eventos de auditoria…" />}
              {events.isError && <p role="alert" className="text-sm text-error">Falha ao carregar eventos de auditoria.</p>}
              {visibleEvents && visibleEvents.length > 0 && (
                <ul className="grid gap-2">
                  {visibleEvents.map((event) => (
                    <li key={event.id} className="flex flex-col gap-2 rounded-xl border border-line p-3 sm:flex-row sm:items-start sm:justify-between sm:p-4">
                      <div className="min-w-0 space-y-0.5 wrap-anywhere">
                        <p className="text-sm font-semibold text-ink">
                          <span className="text-brand">{event.protocolo}</span>
                          {' · '}
                          {describeEvent(event)}
                        </p>
                        <p className="text-xs text-muted">
                          {event.org_nome}
                          {event.actor_email ? ` · por ${event.actor_email}` : ''}
                          {' · origem: '}{event.origem}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-muted">
                        {formatDate(event.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {visibleEvents?.length === 0 && (
                <p className="text-sm text-muted">Nenhum evento de auditoria encontrado.</p>
              )}
            </>
          ) : (
            <>
              {exportsAudit.isLoading && <Spinner label="Carregando exportações…" />}
              {exportsAudit.isError && <p role="alert" className="text-sm text-error">Falha ao carregar registro de exportações.</p>}
              {visibleExports && visibleExports.length > 0 && (
                <ul className="grid gap-2">
                  {visibleExports.map((item) => (
                    <li key={item.id} className="flex flex-col gap-2 rounded-xl border border-line p-3 sm:flex-row sm:items-start sm:justify-between sm:p-4">
                      <div className="min-w-0 space-y-0.5 wrap-anywhere">
                        <p className="text-sm font-semibold text-ink">
                          {item.actor_email}
                          {' · '}
                          <span className="text-brand">{item.export_format.toUpperCase()}</span>
                          {' · '}
                          {item.record_count} registro(s)
                        </p>
                        <p className="text-xs text-muted">
                          {item.status_filter ? `Status: ${item.status_filter}` : 'Todos os status'}
                          {item.org_id ? ` · Órgão #${item.org_id}` : ''}
                          {item.since_filter ? ` · De ${item.since_filter}` : ''}
                          {item.until_filter ? ` · Até ${item.until_filter}` : ''}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-muted">
                        {formatDate(item.created_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {visibleExports?.length === 0 && (
                <p className="text-sm text-muted">Nenhuma exportação registrada ainda.</p>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
