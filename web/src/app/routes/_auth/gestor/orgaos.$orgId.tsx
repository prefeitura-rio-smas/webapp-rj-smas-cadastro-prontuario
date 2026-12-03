import { createFileRoute } from '@tanstack/react-router';
import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/auth-provider';
import {
  useAdminProfessionalTypes,
  useAdminUnits,
  useCreateProfessionalType,
  useCreateUnit,
  useUpdateProfessionalType,
  useUpdateUnit,
} from '@/features/catalog/api/queries';
import { CatalogSection } from '@/features/catalog/components/catalog-section';
import { FormEditor } from '@/features/forms/form-editor';
import { useRequests, useUpdateRequestStatus } from '@/features/requests/api/queries';
import { RequestsTable } from '@/features/requests/components/requests-table';
import { cn } from '@/lib/utils';
import type { RequestStatus } from '@/types/api';

export const Route = createFileRoute('/_auth/gestor/orgaos/$orgId')({
  component: GestorOrgDetailPage,
});

type GestorTab = 'solicitacoes' | 'unidades' | 'profissoes' | 'formulario';
type RequestFilter = 'ALL' | RequestStatus;

function GestorOrgDetailPage() {
  const { orgId: rawOrgId } = Route.useParams();
  const orgId = Number(rawOrgId);
  const { token, me } = useAuth();
  const org = me?.orgs.find((item) => item.id === orgId);
  const isAdmin = me?.role === 'admin';
  const canEditCatalog = isAdmin || Boolean(me?.orgaos_administrados?.some((item) => item.id === orgId));

  const units = useAdminUnits(token, orgId);
  const types = useAdminProfessionalTypes(token, orgId);
  const requests = useRequests(token);

  const createUnit = useCreateUnit(token, orgId);
  const updateUnit = useUpdateUnit(token, orgId);
  const createType = useCreateProfessionalType(token, orgId);
  const updateType = useUpdateProfessionalType(token, orgId);
  const updateStatus = useUpdateRequestStatus(token);

  const [tab, setTab] = useState<GestorTab>('solicitacoes');
  const [statusFilter, setStatusFilter] = useState<RequestFilter>('ALL');
  const [requestQuery, setRequestQuery] = useState('');

  const orgRequests = useMemo(
    () => (requests.data ?? []).filter((request) => request.org_id === orgId),
    [requests.data, orgId],
  );

  const pendingCount = useMemo(
    () => orgRequests.filter((request) => request.status === 'PENDENTE').length,
    [orgRequests],
  );

  const filteredRequests = useMemo(() => {
    const normalized = requestQuery.trim().toLocaleLowerCase('pt-BR');
    return orgRequests.filter((request) => {
      if (statusFilter !== 'ALL' && request.status !== statusFilter) return false;
      if (!normalized) return true;
      return [request.protocolo, request.nome_completo, request.email, request.unit_nome]
        .some((value) => value.toLocaleLowerCase('pt-BR').includes(normalized));
    });
  }, [orgRequests, statusFilter, requestQuery]);

  if (!org && !isAdmin) {
    return (
      <Card>
        <CardContent className="text-sm text-slate-600">
          Você não é gestor deste órgão.
        </CardContent>
      </Card>
    );
  }

  const activeUnitsCount = (units.data ?? []).filter((unit) => unit.ativo).length;
  const activeTypesCount = (types.data ?? []).filter((type) => type.ativo).length;

  const tabs: { id: GestorTab; label: string; badge?: number }[] = [
    { id: 'solicitacoes', label: 'Solicitações', badge: orgRequests.length },
    { id: 'unidades', label: 'Unidades', badge: activeUnitsCount },
    { id: 'profissoes', label: 'Tipos de profissional', badge: activeTypesCount },
    ...(isAdmin ? [{ id: 'formulario' as const, label: 'Formulário' }] : []),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{org?.nome ?? `Órgão #${orgId}`}</h2>
          <p className="mt-1 text-sm text-slate-600">
            Acompanhe solicitações e consulte unidades e profissões disponíveis no formulário.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => {
              setTab('solicitacoes');
              setStatusFilter('PENDENTE');
            }}
            className={cn(
              'rounded-lg border p-3 text-left transition-colors',
              pendingCount > 0
                ? 'border-amber-200 bg-amber-50/70 hover:bg-amber-50'
                : 'border-slate-200 bg-slate-50/60 hover:bg-slate-50',
            )}
          >
            <p className="text-xs font-medium text-slate-600">Pendentes</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{pendingCount}</p>
          </button>

          <button
            type="button"
            onClick={() => {
              setTab('solicitacoes');
              setStatusFilter('ALL');
            }}
            className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-left transition-colors hover:bg-slate-50"
          >
            <p className="text-xs font-medium text-slate-600">Total de solicitações</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{orgRequests.length}</p>
          </button>

          <button
            type="button"
            onClick={() => setTab('unidades')}
            className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-left transition-colors hover:bg-slate-50"
          >
            <p className="text-xs font-medium text-slate-600">Unidades ativas</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{activeUnitsCount}</p>
          </button>

          <button
            type="button"
            onClick={() => setTab('profissoes')}
            className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 text-left transition-colors hover:bg-slate-50"
          >
            <p className="text-xs font-medium text-slate-600">Profissões ativas</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{activeTypesCount}</p>
          </button>
        </div>

        <div role="tablist" aria-label="Seções do órgão" className="flex flex-wrap gap-1 border-t border-slate-100 pt-3">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => setTab(item.id)}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                tab === item.id
                  ? 'bg-sky-50 text-sky-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
              )}
            >
              <span>{item.label}</span>
              {item.badge !== undefined ? (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-xs',
                    tab === item.id ? 'bg-sky-100 text-sky-900' : 'bg-slate-100 text-slate-600',
                  )}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </div>

      {tab === 'solicitacoes' ? (
        <Card>
          <CardHeader>
            <CardTitle>Solicitações do órgão</CardTitle>
            <CardDescription>Filtre por status ou busque por protocolo, nome, e-mail ou unidade.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative min-w-52 flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <Input
                  aria-label="Buscar solicitação"
                  placeholder="Buscar por protocolo, profissional ou unidade…"
                  value={requestQuery}
                  onChange={(event) => setRequestQuery(event.target.value)}
                  className="pl-9 pr-8"
                />
                {requestQuery ? (
                  <button
                    type="button"
                    aria-label="Limpar busca"
                    onClick={() => setRequestQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1 text-xs">
                {(
                  [
                    ['ALL', 'Todas'],
                    ['PENDENTE', 'Pendentes'],
                    ['EM_ANDAMENTO', 'Em andamento'],
                    ['FEITO', 'Feitas'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStatusFilter(key)}
                    className={cn(
                      'rounded-md px-2.5 py-1 font-medium transition-colors',
                      statusFilter === key
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {updateStatus.isError ? (
              <p className="text-sm text-red-700">{updateStatus.error.message}</p>
            ) : null}

            <RequestsTable
              requests={filteredRequests}
              showOrg={false}
              emptyMessage={
                orgRequests.length === 0
                  ? 'Nenhuma solicitação deste órgão.'
                  : 'Nenhuma solicitação encontrada para o filtro atual.'
              }
              onStatusChange={(requestId, status) => updateStatus.mutate({ requestId, status })}
            />
          </CardContent>
        </Card>
      ) : null}

      {tab === 'unidades' ? (
        <CatalogSection
          title="Unidades"
          description="Unidades disponíveis no formulário deste órgão."
          items={units.data ?? []}
          isLoading={units.isLoading}
          emptyMessage="Nenhuma unidade cadastrada."
          searchPlaceholder="Buscar unidade…"
          addLabel="Nova unidade"
          addPlaceholder="Ex.: CRAS Centro"
          inputId="gestor-unit"
          canEdit={canEditCatalog}
          onAdd={(nome) => createUnit.mutateAsync({ nome })}
          addPending={createUnit.isPending}
          addError={createUnit.isError ? createUnit.error.message : null}
          onToggle={(unit) => updateUnit.mutateAsync({ unitId: unit.id, body: { ativo: !unit.ativo } })}
        />
      ) : null}

      {tab === 'profissoes' ? (
        <CatalogSection
          title="Tipos de profissional (profissões)"
          description="Profissões disponíveis no formulário deste órgão."
          items={types.data ?? []}
          isLoading={types.isLoading}
          emptyMessage="Nenhuma profissão cadastrada."
          searchPlaceholder="Buscar profissão…"
          addLabel="Nova profissão"
          addPlaceholder="Ex.: Assistente Social"
          inputId="gestor-type"
          canEdit={canEditCatalog}
          onAdd={(nome) => createType.mutateAsync({ nome })}
          addPending={createType.isPending}
          addError={createType.isError ? createType.error.message : null}
          onToggle={(type) => updateType.mutateAsync({ typeId: type.id, body: { ativo: !type.ativo } })}
        />
      ) : null}

      {tab === 'formulario' && token && isAdmin ? (
        <FormEditor key={orgId} orgId={orgId} token={token} master />
      ) : null}
    </div>
  );
}
