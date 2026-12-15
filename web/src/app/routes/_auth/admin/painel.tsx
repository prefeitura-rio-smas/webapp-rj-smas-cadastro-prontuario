import { createFileRoute, Link } from '@tanstack/react-router';
import { ArrowRight, BriefcaseBusiness, Building2, FileText } from 'lucide-react';

import { PageHeading } from '@/components/page-heading';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-provider';
import { AccessDenied } from '@/features/auth/require-role';
import { useAdminProfessionalTypes, useAdminUnits } from '@/features/catalog/api/queries';
import { REQUESTS_PAGE_LIMIT, useRequests } from '@/features/requests/api/queries';
import type { OrgMembership } from '@/types/api';

export const Route = createFileRoute('/_auth/admin/painel')({
  validateSearch: (search: Record<string, unknown>): { orgId?: number } => ({
    orgId: typeof search.orgId === 'number' && Number.isSafeInteger(search.orgId) && search.orgId > 0
      ? search.orgId
      : undefined,
  }),
  component: AdminDashboardPage,
});

const actionClass = 'inline-flex min-h-11 w-fit items-center gap-2 rounded-lg text-sm font-semibold text-brand hover:underline';

function AdminDashboardPage() {
  const { me, token } = useAuth();
  if (me?.perfil !== 'admin_orgao') return <AccessDenied />;

  const orgs = me.orgaos_administrados ?? [];
  return orgs.length > 0 ? <AdminDashboard orgs={orgs} token={token} /> : (
    <div className="space-y-5">
      <PageHeading title="Painel de administração" />
      <Card className="p-5 text-sm text-muted">Nenhum órgão disponível para administração.</Card>
    </div>
  );
}

function AdminDashboard({ orgs, token }: { orgs: OrgMembership[]; token: string | null }) {
  const { orgId } = Route.useSearch();
  const navigate = Route.useNavigate();
  const org = orgs.find((item) => item.id === orgId) ?? orgs[0];
  const units = useAdminUnits(token, org.id);
  const professions = useAdminProfessionalTypes(token, org.id);
  const requests = useRequests(token);
  const orgRequests = requests.data?.filter((request) => request.org_id === org.id);
  const indicators = [
    { label: 'Pendentes', value: orgRequests?.filter((request) => request.status === 'PENDENTE').length },
    { label: 'Em andamento', value: orgRequests?.filter((request) => request.status === 'EM_ANDAMENTO').length },
    { label: 'Concluídas', value: orgRequests?.filter((request) => request.status === 'FEITO').length },
    { label: 'Total recebido', value: orgRequests?.length },
  ];
  const catalogs = [
    { title: 'Unidades', activeLabel: 'Ativas', action: 'Gerenciar unidades', section: 'unidades', query: units, icon: Building2 },
    {
      title: 'Tipos de profissional', activeLabel: 'Ativos', action: 'Gerenciar tipos de profissional',
      section: 'profissoes', query: professions, icon: BriefcaseBusiness,
    },
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-xl border border-line bg-brand-soft p-5 sm:flex-row sm:items-end sm:justify-between sm:p-6">
        <PageHeading
          title="Painel de administração"
          description={orgs.length === 1
            ? `${org.nome} · Gestão de catálogos, formulário e solicitações do órgão.`
            : 'Gestão multiórgão de catálogos, formulários e solicitações.'}
        />
        {orgs.length > 1 && (
          <div className="flex min-w-0 flex-col gap-1 sm:w-80">
            <Label htmlFor="dashboard-org">Órgão</Label>
            <Select id="dashboard-org" value={org.id}
              onChange={(event) => void navigate({ search: { orgId: Number(event.target.value) } })}>
              {orgs.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}
            </Select>
          </div>
        )}
      </div>

      <section aria-labelledby="dashboard-requests">
        <Card className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div>
              <h2 id="dashboard-requests" className="text-lg font-semibold text-brand">Operação de acesso</h2>
              <p className="text-sm text-muted">Acompanhamento das solicitações vinculadas a {org.nome}.</p>
            </div>
            <Link to="/admin/solicitacoes" search={{ orgId: org.id }} className={actionClass}>
              Abrir fila de solicitações
              <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
          {requests.isLoading && <Spinner label="Carregando indicadores…" />}
          {requests.isError && <p role="alert" className="text-sm text-error">Falha ao carregar os indicadores.</p>}
          {orgRequests && (
            <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
              {indicators.map(({ label, value }) => (
                <div key={label} className="rounded-lg bg-surface-muted p-3">
                  <dt className="text-sm text-muted">{label}</dt>
                  <dd className="mt-1 text-2xl font-bold text-ink">{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {requests.data && requests.data.length >= REQUESTS_PAGE_LIMIT && (
            <p className="text-sm text-muted">
              Indicadores calculados a partir dos {REQUESTS_PAGE_LIMIT} registros mais recentes disponíveis ao perfil.
            </p>
          )}
        </Card>
      </section>

      <section aria-labelledby="dashboard-catalogs" className="space-y-3">
        <h2 id="dashboard-catalogs" className="text-lg font-semibold text-brand">Configuração do órgão</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {catalogs.map(({ title, activeLabel, action, section, query, icon: Icon }) => (
            <Card key={section} className="flex flex-col items-start gap-4 p-4 sm:p-5">
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                  <Icon className="size-5" aria-hidden="true" />
                </span>
                <h3 className="font-semibold text-ink">{title}</h3>
              </div>
              {query.isLoading && <Spinner label="Carregando catálogo…" />}
              {query.isError && <p role="alert" className="text-sm text-error">Falha ao carregar o catálogo.</p>}
              {query.data && (
                <dl className="flex gap-6">
                  <div>
                    <dt className="text-sm text-muted">{activeLabel}</dt>
                    <dd className="text-2xl font-bold text-ink">{query.data.filter((item) => item.ativo).length}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted">Total</dt>
                    <dd className="text-2xl font-bold text-ink">{query.data.length}</dd>
                  </div>
                </dl>
              )}
              <div className="mt-auto w-full border-t border-line/60 pt-2">
                <Link to="/admin/orgaos/$orgId" params={{ orgId: String(org.id) }} search={{ secao: section }}
                  className={actionClass}>
                  {action}
                  <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                </Link>
              </div>
            </Card>
          ))}
          <Card className="flex flex-col items-start gap-4 p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                <FileText className="size-5" aria-hidden="true" />
              </span>
              <h3 className="font-semibold text-ink">Formulário</h3>
            </div>
            <p className="text-sm text-muted">
              Ajuste perguntas opcionais, adicione campos extras e publique atualizações do formulário.
            </p>
            <div className="mt-auto w-full border-t border-line/60 pt-2">
              <Link to="/admin/orgaos/$orgId" params={{ orgId: String(org.id) }} search={{ secao: 'formulario' }}
                className={actionClass}>
                Configurar formulário
                <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            </div>
          </Card>
        </div>
      </section>
    </div>
  );
}
