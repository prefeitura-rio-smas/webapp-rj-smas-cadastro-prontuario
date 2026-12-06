import { Link, createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

import { PageHeading } from '@/components/page-heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import { OrgAdmins } from '@/features/admin/org-admins';
import { orgSectionControl, orgSectionIdle, orgSections } from '@/features/admin/org-sections';
import {
  useAddGestor,
  useAdminOrg,
  useRemoveGestor,
  useUpdateOrg,
} from '@/features/admin/api/queries';
import { useAuth } from '@/features/auth/auth-provider';
import { resolvePanelMe, resolvePanelToken } from '@/features/auth/panel-access';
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
  const panelMe = resolvePanelMe(me);
  const panelToken = resolvePanelToken(me, token);
  const detail = useAdminOrg(panelToken, orgId);
  const units = useAdminUnits(panelToken, orgId);
  const types = useAdminProfessionalTypes(panelToken, orgId);

  const updateOrg = useUpdateOrg(panelToken, orgId);
  const addGestor = useAddGestor(panelToken, orgId);
  const removeGestor = useRemoveGestor(panelToken, orgId);
  const createUnit = useCreateUnit(panelToken, orgId);
  const updateUnit = useUpdateUnit(panelToken, orgId);
  const createType = useCreateProfessionalType(panelToken, orgId);
  const updateType = useUpdateProfessionalType(panelToken, orgId);

  const [nome, setNome] = useState('');
  const [sigla, setSigla] = useState('');
  const [gestorEmail, setGestorEmail] = useState('');

  if (detail.isLoading) return <Spinner label="Carregando órgão…" />;
  if (detail.isError) {
    const notFound = detail.error instanceof ApiError && detail.error.status === 404;
    return <p role="alert" className="text-sm text-error">{notFound ? 'Órgão não encontrado.' : 'Falha ao carregar o órgão.'}</p>;
  }
  if (!detail.data) return null;

  const org = detail.data.org;
  const isMaster = panelMe.role === 'admin';
  const counts: Partial<Record<AdminOrgTab, number>> = {
    unidades: units.data?.filter((unit) => unit.ativo).length,
    profissoes: types.data?.filter((type) => type.ativo).length,
  };
  const tabs = orgSections.filter(({ masterOnly }) => isMaster || !masterOnly);
  const tab = tabs.find((item) => item.id === secao)?.id ?? 'unidades';

  return (
    <div className="flex flex-col gap-5">
      <Link to="/admin" className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-brand underline">Voltar aos órgãos</Link>
      <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-5">
        <div>
          <PageHeading title={org.nome} />
          {org.sigla || !org.ativo ? (
            <p className="mt-1 text-sm text-muted">
              {[org.sigla, org.ativo ? null : 'inativo'].filter(Boolean).join(' · ')}
            </p>
          ) : null}
        </div>

        <div role="group" aria-label="Seções do órgão" className={cn('flex flex-wrap border-t border-line pt-3', isMaster ? 'gap-2' : 'gap-1')}>
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={tab === item.id}
              onClick={() => void navigate({ search: { secao: item.id }, replace: true })}
              className={cn(
                isMaster ? orgSectionControl : 'inline-flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                isMaster
                  ? (tab === item.id ? 'border-action bg-action text-on-action hover:bg-action-hover' : orgSectionIdle)
                  : (tab === item.id ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-surface-muted hover:text-ink'),
              )}
            >
              <span>{item.label}</span>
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

      {tab === 'formulario' && isMaster ? (
        <FormEditor key={orgId} orgId={orgId} token={panelToken} active={org.ativo} master />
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

          <div className="grid gap-6 lg:grid-cols-2">
            <OrgAdmins key={orgId} orgId={orgId} token={panelToken} />

            <Card>
              <CardHeader>
                <CardTitle>Gestores</CardTitle>
                <CardDescription>Quem pode consultar e abrir solicitações neste órgão.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <form
                  className="flex flex-col items-start gap-2 sm:flex-row sm:items-end"
                  onSubmit={(event) => {
                    event.preventDefault();
                    addGestor.mutate(gestorEmail.trim(), { onSuccess: () => setGestorEmail('') });
                  }}
                >
                  <div className="flex w-full min-w-0 flex-col gap-1 sm:w-auto sm:flex-1">
                    <Label htmlFor="gestor">E-mail @prefeitura.rio</Label>
                    <Input
                      id="gestor"
                      type="email"
                      value={gestorEmail}
                      onChange={(event) => setGestorEmail(event.target.value)}
                      required
                    />
                  </div>
                  <Button type="submit" disabled={addGestor.isPending}>
                    Adicionar
                  </Button>
                </form>
                {addGestor.isError && <p role="alert" className="text-sm text-error">{addGestor.error.message}</p>}
                {removeGestor.isError && <p role="alert" className="text-sm text-error">{removeGestor.error.message}</p>}
                <ul className="divide-y divide-line">
                  {detail.data.gestores.map((gestor) => (
                    <li key={gestor.user_id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                      <div>
                        <p className="text-sm wrap-anywhere text-ink">{gestor.email}</p>
                        {!gestor.ativo ? <p className="text-xs text-subtle">inativo</p> : null}
                      </div>
                      {gestor.ativo ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={removeGestor.isPending}
                          onClick={() => removeGestor.mutate(gestor.user_id)}
                        >
                          Remover
                        </Button>
                      ) : null}
                    </li>
                  ))}
                  {detail.data.gestores.length === 0 ? (
                    <li className="py-2 text-sm text-muted">Nenhum gestor vinculado.</li>
                  ) : null}
                </ul>
              </CardContent>
            </Card>
          </div>
        </section>
      ) : null}
    </div>
  );
}
