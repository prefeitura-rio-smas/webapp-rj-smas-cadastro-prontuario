import { createFileRoute } from '@tanstack/react-router';
import { Download, History, Search } from 'lucide-react';
import { useMemo, useState } from 'react';

import { PageHeading } from '@/components/page-heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { useAdminOrgs, useAuditEvents, useExportAudit } from '@/features/admin/api/queries';
import { AuditEventCard, AuditExportCard } from '@/features/admin/audit-records';
import { auditEventTypes, auditStatusLabel, describeAuditEvent } from '@/features/admin/audit';
import { useAuth } from '@/features/auth/auth-provider';
import { RequireRole } from '@/features/auth/require-role';
import { normalizeSearch } from '@/lib/utils';
import type { ExportAuditRecord } from '@/types/api';

export const Route = createFileRoute('/_auth/admin/auditoria')({
  component: () => (
    <RequireRole roles={['admin']}>
      <AdminAuditPage />
    </RequireRole>
  ),
});

const eventLimit = 200;
const exportLimit = 100;

function AdminAuditPage() {
  const { token } = useAuth();
  const [tab, setTab] = useState<'eventos' | 'exportacoes'>('eventos');
  const [eventQuery, setEventQuery] = useState('');
  const [eventType, setEventType] = useState('');
  const [exportQuery, setExportQuery] = useState('');
  const [exportFormat, setExportFormat] = useState('');

  const events = useAuditEvents(token, eventLimit);
  const exportsAudit = useExportAudit(token, exportLimit);
  const { data: orgs } = useAdminOrgs(token);
  const orgNames = useMemo(() => new Map(orgs?.map((org) => [org.id, org.nome])), [orgs]);
  const eventRecords = useMemo(() => events.data?.map(describeAuditEvent), [events.data]);

  function exportOrgName(item: ExportAuditRecord) {
    return item.org_id === null ? 'Todos os órgãos no escopo da conta' : (orgNames.get(item.org_id) ?? 'Órgão #' + item.org_id);
  }

  const eventSearch = normalizeSearch(eventQuery);
  const exportSearch = normalizeSearch(exportQuery);
  const visibleEvents = eventRecords?.filter((event) => (
    (!eventType || event.tipo === eventType)
    && [event.protocolo, event.org_nome, event.actor_email, event.title, ...event.afterFields.map(([, value]) => value)]
      .some((value) => normalizeSearch(value ?? '').includes(eventSearch))
  ));
  const visibleExports = exportsAudit.data?.filter((item) => (
    (!exportFormat || item.export_format === exportFormat)
    && [item.actor_email, item.export_format, item.status_filter, auditStatusLabel(item.status_filter), exportOrgName(item)]
      .some((value) => normalizeSearch(value ?? '').includes(exportSearch))
  ));

  const showingEvents = tab === 'eventos';
  const query = showingEvents ? eventQuery : exportQuery;
  const setQuery = showingEvents ? setEventQuery : setExportQuery;
  const selectedFilter = showingEvents ? eventType : exportFormat;
  const setFilter = showingEvents ? setEventType : setExportFormat;
  const records = showingEvents ? events : exportsAudit;
  const visibleCount = showingEvents ? visibleEvents?.length : visibleExports?.length;
  const totalCount = records.data?.length;

  return (
    <div className="flex flex-col gap-5">
      <PageHeading
        title="Auditoria"
        description="Consulte as alterações nas solicitações e os registros de exportação de dados."
      />

      <div role="group" aria-label="Seções de auditoria" className="grid gap-2 rounded-xl border border-line bg-surface p-2 sm:grid-cols-2">
        <Button aria-pressed={showingEvents} variant={showingEvents ? 'default' : 'outline'} onClick={() => setTab('eventos')}>
          <History className="size-4 shrink-0" aria-hidden="true" />
          Eventos de solicitações
        </Button>
        <Button aria-pressed={!showingEvents} variant={showingEvents ? 'outline' : 'default'} onClick={() => setTab('exportacoes')}>
          <Download className="size-4 shrink-0" aria-hidden="true" />
          Exportações (LGPD)
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{showingEvents ? 'Histórico de eventos' : 'Registro de exportações'}</CardTitle>
          <CardDescription>
            {showingEvents
              ? 'Até ' + eventLimit + ' eventos mais recentes.'
              : 'Até ' + exportLimit + ' exportações mais recentes.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid items-end gap-3 rounded-xl border border-line bg-surface-muted p-3 sm:p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,14rem)_auto]">
            <div className="min-w-0 space-y-1">
              <Label htmlFor="audit-search">Buscar na auditoria</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
                <Input
                  id="audit-search"
                  type="search"
                  className="pl-9"
                  placeholder={showingEvents ? 'Protocolo, autor ou órgão…' : 'Autor, formato, órgão ou status…'}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
            </div>
            {showingEvents ? (
              <div className="min-w-0 space-y-1">
                <Label htmlFor="audit-type">Tipo de evento</Label>
                <Select id="audit-type" value={eventType} onChange={(event) => setEventType(event.target.value)}>
                  <option value="">Todos os tipos</option>
                  {Object.entries(auditEventTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </Select>
              </div>
            ) : (
              <div className="min-w-0 space-y-1">
                <Label htmlFor="audit-format">Formato</Label>
                <Select id="audit-format" value={exportFormat} onChange={(event) => setExportFormat(event.target.value)}>
                  <option value="">Todos os formatos</option>
                  <option value="csv">CSV</option>
                  <option value="json">JSON</option>
                </Select>
              </div>
            )}
            {(query || selectedFilter) && (
              <Button variant="outline" onClick={() => { setQuery(''); setFilter(''); }}>
                Limpar filtros
              </Button>
            )}
          </div>

          {records.isLoading && <Spinner label={showingEvents ? 'Carregando eventos…' : 'Carregando exportações…'} />}
          {records.isError && (
            <p role="alert" className="rounded-lg bg-error-soft p-3 text-sm text-error">
              {showingEvents ? 'Falha ao carregar os eventos de auditoria.' : 'Falha ao carregar o registro de exportações.'}
            </p>
          )}

          {visibleCount !== undefined && totalCount !== undefined && totalCount > 0 && (
            <p role="status" className="text-sm text-muted">{visibleCount} de {totalCount} registros carregados</p>
          )}
          {visibleCount === 0 && (
            <p className="rounded-lg border border-dashed border-line p-4 text-sm text-muted">
              {totalCount ? 'Nenhum registro corresponde aos filtros atuais.'
                : showingEvents ? 'Nenhum evento de auditoria registrado.' : 'Nenhuma exportação registrada.'}
            </p>
          )}
          {visibleCount !== undefined && visibleCount > 0 && (
            <ul aria-label={showingEvents ? 'Eventos de auditoria' : 'Exportações registradas'} className="grid gap-3" key={tab}>
              {showingEvents
                ? visibleEvents?.map((event) => <AuditEventCard key={event.id} event={event} />)
                : visibleExports?.map((item) => <AuditExportCard key={item.id} item={item} orgName={exportOrgName(item)} />)}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
