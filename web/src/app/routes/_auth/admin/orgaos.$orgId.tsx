import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

import { PageHeading } from '@/components/page-heading';
import { BackLink } from '@/components/ui/back-link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { OrgAdmins } from '@/features/admin/org-admins';
import { orgSectionControl, orgSectionIdle, orgSections } from '@/features/admin/org-sections';
import {
  useAdminOrg,
  useUpdateOrg,
} from '@/features/admin/api/queries';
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
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';

type AdminOrgTab = (typeof orgSections)[number]['id'];

export const Route = createFileRoute('/_auth/admin/orgaos/$orgId')({
  validateSearch: (search: Record<string, unknown>): { secao?: AdminOrgTab } => {
    const section = search.secao;
    return {
      secao: orgSections.find(({ id }) => id === section)?.id,
    };
  },
  component: AdminOrgDetailPage,
});

function AdminOrgDetailPage() {
  const { orgId: rawOrgId } = Route.useParams();
  const { secao } = Route.useSearch();
  const navigate = Route.useNavigate();
  const orgId = Number(rawOrgId);
  const { token, me } = useAuth();
  const detail = useAdminOrg(token, orgId);
  const units = useAdminUnits(token, orgId);
  const types = useAdminProfessionalTypes(token, orgId);

  const updateOrg = useUpdateOrg(token, orgId);
  const createUnit = useCreateUnit(token, orgId);
  const updateUnit = useUpdateUnit(token, orgId);
  const createType = useCreateProfessionalType(token, orgId);
  const updateType = useUpdateProfessionalType(token, orgId);

  const [nome, setNome] = useState('');
  const [sigla, setSigla] = useState('');

  if (detail.isLoading) return <Spinner label="Carregando órgão…" />;
  if (detail.isError) {
    const notFound = detail.error instanceof ApiError && detail.error.status === 404;
    return <p role="alert" className="text-sm text-error">{notFound ? 'Órgão não encontrado.' : 'Falha ao carregar o órgão.'}</p>;
  }
  if (!detail.data) return null;

  const org = detail.data.org;
  const isMaster = me?.role === 'admin';
  const counts: Partial<Record<AdminOrgTab, number>> = {
    unidades: units.data?.filter((unit) => unit.ativo).length,
    profissoes: types.data?.filter((type) => type.ativo).length,
  };
  const tabs = orgSections.filter(({ masterOnly }) => isMaster || !masterOnly);
  const tab = tabs.find((item) => item.id === secao)?.id ?? 'unidades';

  return (
    <div className="flex flex-col gap-5">
      <BackLink to={isMaster ? '/admin' : '/admin/painel'}>
        {isMaster ? 'Voltar aos órgãos' : 'Voltar ao painel'}
      </BackLink>
      <PageHeading title={org.nome} description={[org.sigla, org.ativo ? null : 'Inativo'].filter(Boolean).join(' · ')} />

      <div role="group" aria-label="Seções do órgão" className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface p-2 sm:flex sm:flex-wrap">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tab === item.id}
            onClick={() => void navigate({ search: { secao: item.id }, replace: true })}
            className={cn(
              orgSectionControl,
              tab === item.id ? 'border-action bg-action text-on-action hover:bg-action-hover' : orgSectionIdle,
            )}
          >
            <span className="min-w-0 wrap-anywhere">{item.label}</span>
            {counts[item.id] !== undefined ? (
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs',
                  tab === item.id ? 'bg-brand-soft text-brand' : 'bg-surface-muted text-muted',
                )}
              >
                {counts[item.id]}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {tab === 'unidades' && units.isError && <p role="alert" className="text-sm text-error">Falha ao carregar as unidades.</p>}
      {tab === 'unidades' && (!units.isError || units.data) ? (
        <CatalogSection
          title="Unidades"
          description="Lista usada no formulário deste órgão."
          items={units.data ?? []}
          isLoading={units.isLoading}
          emptyMessage="Nenhuma unidade cadastrada."
          searchPlaceholder="Buscar unidade…"
          addLabel="Nova unidade"
          addPlaceholder="Ex.: CRAS Centro"
          inputId="unit"
          canEdit
          onAdd={(value) => createUnit.mutateAsync({ nome: value })}
          addPending={createUnit.isPending}
          addError={createUnit.isError ? createUnit.error.message : null}
          onToggle={(unit) => updateUnit.mutateAsync({ unitId: unit.id, body: { ativo: !unit.ativo } })}
        />
      ) : null}

      {tab === 'profissoes' && types.isError && <p role="alert" className="text-sm text-error">Falha ao carregar os tipos de profissional.</p>}
      {tab === 'profissoes' && (!types.isError || types.data) ? (
        <CatalogSection
          title="Tipos de profissional (profissões)"
          description="Profissões exibidas no formulário deste órgão."
          items={types.data ?? []}
          isLoading={types.isLoading}
          emptyMessage="Nenhuma profissão cadastrada."
          searchPlaceholder="Buscar profissão…"
          addLabel="Nova profissão"
          addPlaceholder="Ex.: Assistente Social"
          inputId="type"
          canEdit
          onAdd={(value) => createType.mutateAsync({ nome: value })}
          addPending={createType.isPending}
          addError={createType.isError ? createType.error.message : null}
          onToggle={(type) => updateType.mutateAsync({ typeId: type.id, body: { ativo: !type.ativo } })}
        />
      ) : null}

      {tab === 'formulario' && token ? (
        <FormEditor key={orgId} orgId={orgId} token={token} active={org.ativo} master={isMaster} />
      ) : null}

      {tab === 'gestao' && isMaster ? (
        <section aria-label="Equipe e órgão" className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Dados do órgão</CardTitle>
              <CardDescription>Altere nome, sigla ou status de ativação do órgão.</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                className="flex flex-wrap items-end gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  updateOrg.mutate({
                    nome: nome.trim() || undefined,
                    sigla: sigla.trim() || undefined,
                  }, {
                    onSuccess: () => {
                      setNome('');
                      setSigla('');
                    },
                  });
                }}
              >
                <div className="flex flex-col gap-1">
                  <Label htmlFor="nome">Nome</Label>
                  <Input
                    id="nome"
                    value={nome}
                    placeholder={org.nome}
                    onChange={(event) => setNome(event.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="sigla">Sigla</Label>
                  <Input
                    id="sigla"
                    value={sigla}
                    placeholder={org.sigla ?? ''}
                    onChange={(event) => setSigla(event.target.value)}
                  />
                </div>
                <Button type="submit" disabled={updateOrg.isPending}>
                  Salvar
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={updateOrg.isPending}
                  onClick={() => updateOrg.mutate({ ativo: !org.ativo })}
                >
                  {org.ativo ? 'Desativar órgão' : 'Reativar órgão'}
                </Button>
              </form>
              {updateOrg.isError ? (
                <p role="alert" className="mt-2 text-sm text-error">{updateOrg.error.message}</p>
              ) : null}
            </CardContent>
          </Card>

          {token ? <OrgAdmins key={orgId} orgId={orgId} token={token} /> : null}
        </section>
      ) : null}
    </div>
  );
}
