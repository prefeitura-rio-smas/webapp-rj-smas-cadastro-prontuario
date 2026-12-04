import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { OrgAdmins } from '@/features/admin/org-admins';
import {
  useAddGestor,
  useAdminOrg,
  useRemoveGestor,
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
import { cn } from '@/lib/utils';

export const Route = createFileRoute('/_auth/admin/orgaos/$orgId')({
  component: AdminOrgDetailPage,
});

type AdminOrgTab = 'unidades' | 'profissoes' | 'formulario' | 'gestao';

function AdminOrgDetailPage() {
  const { orgId: rawOrgId } = Route.useParams();
  const orgId = Number(rawOrgId);
  const { token, me } = useAuth();
  const detail = useAdminOrg(token, orgId);
  const units = useAdminUnits(token, orgId);
  const types = useAdminProfessionalTypes(token, orgId);

  const updateOrg = useUpdateOrg(token, orgId);
  const addGestor = useAddGestor(token, orgId);
  const removeGestor = useRemoveGestor(token, orgId);
  const createUnit = useCreateUnit(token, orgId);
  const updateUnit = useUpdateUnit(token, orgId);
  const createType = useCreateProfessionalType(token, orgId);
  const updateType = useUpdateProfessionalType(token, orgId);

  const [tab, setTab] = useState<AdminOrgTab>('unidades');
  const [nome, setNome] = useState('');
  const [sigla, setSigla] = useState('');
  const [gestorEmail, setGestorEmail] = useState('');

  if (detail.isLoading) return <p className="text-sm text-slate-600">Carregando…</p>;
  if (detail.isError) return <p className="text-sm text-red-700">Órgão não encontrado.</p>;
  if (!detail.data) return null;

  const org = detail.data.org;
  const isMaster = me?.role === 'admin';
  const activeUnitsCount = (units.data ?? []).filter((unit) => unit.ativo).length;
  const activeTypesCount = (types.data ?? []).filter((type) => type.ativo).length;
  const activeGestoresCount = detail.data.gestores.filter((gestor) => gestor.ativo).length;

  const tabs: { id: AdminOrgTab; label: string; badge?: number }[] = [
    { id: 'unidades', label: 'Unidades', badge: activeUnitsCount },
    { id: 'profissoes', label: 'Tipos de profissional', badge: activeTypesCount },
    ...(isMaster
      ? [
          { id: 'formulario' as const, label: 'Formulário' },
          { id: 'gestao' as const, label: 'Equipe e órgão', badge: activeGestoresCount },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div>
          <h2 className="text-xl font-bold text-slate-900">{org.nome}</h2>
          {org.sigla || !org.ativo ? (
            <p className="mt-1 text-sm text-slate-600">
              {[org.sigla, org.ativo ? null : 'inativo'].filter(Boolean).join(' · ')}
            </p>
          ) : null}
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

      {tab === 'unidades' ? (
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

      {tab === 'profissoes' ? (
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

      {tab === 'formulario' && token && isMaster ? (
        <FormEditor key={orgId} orgId={orgId} token={token} active={org.ativo} master />
      ) : null}

      {tab === 'gestao' && isMaster ? (
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Dados do órgão</CardTitle>
              <CardDescription>Altere nome, sigla ou status de ativação do órgão.</CardDescription>
            </CardHeader>
            <CardContent>
              <form
                className="flex flex-wrap items-end gap-3"
                onSubmit={async (event) => {
                  event.preventDefault();
                  await updateOrg.mutateAsync({
                    nome: nome.trim() || undefined,
                    sigla: sigla.trim() || undefined,
                  });
                  setNome('');
                  setSigla('');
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
                  onClick={() => updateOrg.mutate({ ativo: !org.ativo })}
                >
                  {org.ativo ? 'Desativar órgão' : 'Reativar órgão'}
                </Button>
              </form>
              {updateOrg.isError ? (
                <p className="mt-2 text-sm text-red-700">{updateOrg.error.message}</p>
              ) : null}
            </CardContent>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            {token ? <OrgAdmins key={orgId} orgId={orgId} token={token} /> : null}

            <Card>
              <CardHeader>
                <CardTitle>Gestores</CardTitle>
                <CardDescription>Quem gerencia as solicitações deste órgão.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <form
                  className="flex items-end gap-2"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    await addGestor.mutateAsync(gestorEmail.trim());
                    setGestorEmail('');
                  }}
                >
                  <div className="flex flex-1 flex-col gap-1">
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
                {addGestor.isError ? (
                  <p className="text-sm text-red-700">{addGestor.error.message}</p>
                ) : null}
                <ul className="divide-y divide-slate-100">
                  {detail.data.gestores.map((gestor) => (
                    <li key={gestor.user_id} className="flex items-center justify-between gap-3 py-2">
                      <div>
                        <p className="text-sm text-slate-800">{gestor.email}</p>
                        {!gestor.ativo ? <p className="text-xs text-slate-500">inativo</p> : null}
                      </div>
                      {gestor.ativo ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void removeGestor.mutateAsync(gestor.user_id)}
                        >
                          Remover
                        </Button>
                      ) : null}
                    </li>
                  ))}
                  {detail.data.gestores.length === 0 ? (
                    <li className="py-2 text-sm text-slate-600">Nenhum gestor vinculado.</li>
                  ) : null}
                </ul>
              </CardContent>
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
