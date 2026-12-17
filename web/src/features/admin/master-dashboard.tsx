import { Link } from '@tanstack/react-router';
import { ArrowRight, Building2, ClipboardList, Database, UsersRound } from 'lucide-react';

import { PageHeading } from '@/components/page-heading';
import { buttonVariants } from '@/components/ui/button-variants';
import { Card } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import { useAdminOrgs, useDbStatus, useExportAudit } from '@/features/admin/api/queries';
import { REQUESTS_PAGE_LIMIT, useRequests } from '@/features/requests/api/queries';

const iconClass = 'size-9 shrink-0 rounded-lg bg-brand-soft p-2 text-brand';
const metricClass = 'mt-1 text-2xl font-bold tabular-nums text-ink';

export function MasterDashboard({ token }: { token: string | null }) {
  const orgs = useAdminOrgs(token);
  const requests = useRequests(token);
  const dbStatus = useDbStatus(token);
  const exportAudit = useExportAudit(token);
  const active = orgs.data?.filter((org) => org.ativo).length ?? 0;
  const statusTotals = dbStatus.data?.requests_by_status;
  const usingDbTotals = Boolean(statusTotals);
  const indicators = [
    {
      label: 'Pendentes',
      value: statusTotals ? (statusTotals.PENDENTE ?? 0) : requests.data?.filter((request) => request.status === 'PENDENTE').length,
    },
    {
      label: 'Em andamento',
      value: statusTotals ? (statusTotals.EM_ANDAMENTO ?? 0) : requests.data?.filter((request) => request.status === 'EM_ANDAMENTO').length,
    },
    {
      label: 'Concluídas',
      value: statusTotals ? (statusTotals.FEITO ?? 0) : requests.data?.filter((request) => request.status === 'FEITO').length,
    },
    {
      label: usingDbTotals ? 'Total' : 'Total carregado',
      value: usingDbTotals ? dbStatus.data?.requests_total : requests.data?.length,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeading
        title="Painel Master"
        description="Administração multiórgão de catálogos, formulários, usuários e solicitações do Prontuário Carioca."
      />

      <Card className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
          <div>
            <h2 className="flex items-center gap-3 text-lg font-semibold text-brand">
              <ClipboardList className={iconClass} aria-hidden="true" />
              Fila global de solicitações
            </h2>
            <p className="mt-1 text-sm text-muted">
              Visão consolidada dos pedidos de acesso recebidos em todos os órgãos.
            </p>
          </div>
          <Link to="/admin/solicitacoes" className={buttonVariants({ className: 'w-full sm:w-fit' })}>
            Abrir fila global <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>
        {requests.isLoading && <Spinner label="Carregando indicadores…" />}
        {requests.isError && <p role="alert" className="text-sm text-error">Falha ao carregar os indicadores da fila.</p>}
        {requests.data && (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {indicators.map(({ label, value }) => (
              <div key={label} className="rounded-lg bg-surface-muted p-3">
                <dt className="text-sm text-muted">{label}</dt>
                <dd className={metricClass}>{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {!usingDbTotals && requests.data && requests.data.length >= REQUESTS_PAGE_LIMIT && (
          <p className="text-sm text-muted">
            Os indicadores consideram os {REQUESTS_PAGE_LIMIT} registros carregados mais recentes.
          </p>
        )}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="flex flex-col gap-3 p-4 sm:p-5">
          <h2 className="flex items-center gap-3 text-lg font-semibold text-brand">
            <Building2 className={iconClass} aria-hidden="true" />
            Órgãos
          </h2>
          <p className="text-sm text-muted">
            Cadastre órgãos participantes e acompanhe unidades, profissões e formulários de cada um.
          </p>
          {orgs.isLoading && <Spinner label="Carregando órgãos…" />}
          {orgs.isError && <p role="alert" className="text-sm text-error">Falha ao carregar os órgãos.</p>}
          {orgs.data && (
            <dl className="flex gap-8">
              <div><dt className="text-sm text-muted">Ativos</dt><dd className={metricClass}>{active}</dd></div>
              <div><dt className="text-sm text-muted">Inativos</dt><dd className={metricClass}>{orgs.data.length - active}</dd></div>
            </dl>
          )}
          <div className="mt-auto border-t border-line pt-3">
            <Link to="/admin" hash="novo-orgao" className={buttonVariants({ variant: 'outline', className: 'w-full sm:w-fit' })}>
              Cadastro de órgãos <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </Card>
        <Card className="flex flex-col gap-3 p-4 sm:p-5">
          <h2 className="flex items-center gap-3 text-lg font-semibold text-brand">
            <UsersRound className={iconClass} aria-hidden="true" />
            Usuários e permissões
          </h2>
          <p className="text-sm text-muted">
            Autorize contas Master e administradores de órgão.
          </p>
          <div className="mt-auto border-t border-line pt-3">
            <Link to="/admin/usuarios" className={buttonVariants({ variant: 'outline', className: 'w-full sm:w-fit' })}>
              Gerenciar usuários <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </Card>
      </div>
      {dbStatus.data && (
        <Card className="space-y-3 p-4 sm:p-5">
          <h2 className="flex items-center gap-3 text-lg font-semibold text-brand">
            <Database className={iconClass} aria-hidden="true" />
            Saúde do sistema e fila de e-mails
          </h2>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-surface-muted p-3">
              <dt className="text-sm text-muted">Banco / Schema</dt>
              <dd className="mt-1 text-sm font-semibold text-ink">
                {dbStatus.data.engine} · {dbStatus.data.schema_version ?? '—'}
              </dd>
            </div>
            <div className="rounded-lg bg-surface-muted p-3">
              <dt className="text-sm text-muted">Tamanho (SQLite + WAL)</dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-ink">
                {formatBytes(dbStatus.data.db_size_bytes + dbStatus.data.wal_size_bytes)}
              </dd>
            </div>
            <div className="rounded-lg bg-surface-muted p-3">
              <dt className="text-sm text-muted">E-mails pendentes</dt>
              <dd className={metricClass}>{dbStatus.data.mail_queue.pending ?? 0}</dd>
            </div>
            <div className="rounded-lg bg-surface-muted p-3">
              <dt className="text-sm text-muted">E-mails p/ verificar</dt>
              <dd className={metricClass}>{dbStatus.data.mail_queue.review ?? 0}</dd>
            </div>
          </dl>
          {exportAudit.data && exportAudit.data.length > 0 && (
            <div className="border-t border-line pt-3">
              <h3 className="mb-2 text-sm font-semibold text-ink">Últimas exportações (Auditoria LGPD)</h3>
              <ul className="space-y-1 text-xs text-muted">
                {exportAudit.data.map((item) => (
                  <li key={item.id} className="flex flex-wrap gap-x-2">
                    <span className="font-medium text-ink">{item.actor_email}</span>
                    <span>exportou {item.record_count} registro(s) em {item.export_format.toUpperCase()}</span>
                    <span>· {formatAuditDate(item.created_at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

const auditDateFormatter = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function formatAuditDate(value: string) {
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : auditDateFormatter.format(parsed);
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
