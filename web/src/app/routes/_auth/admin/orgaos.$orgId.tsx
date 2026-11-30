import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/features/auth/auth-provider';
import {
  useAddGestor,
  useAdminOrg,
  useRemoveGestor,
  useUpdateOrg,
} from '@/features/admin/api/queries';
import {
  useAdminProfessionalTypes,
  useAdminUnits,
  useCreateProfessionalType,
  useCreateUnit,
  useUpdateProfessionalType,
  useUpdateUnit,
} from '@/features/catalog/api/queries';

export const Route = createFileRoute('/_auth/admin/orgaos/$orgId')({
  component: AdminOrgDetailPage,
});

function AdminOrgDetailPage() {
  const { orgId: rawOrgId } = Route.useParams();
  const orgId = Number(rawOrgId);
  const { token } = useAuth();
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

  const [nome, setNome] = useState('');
  const [sigla, setSigla] = useState('');
  const [gestorEmail, setGestorEmail] = useState('');
  const [unitName, setUnitName] = useState('');
  const [typeName, setTypeName] = useState('');

  if (detail.isLoading) return <p className="text-sm text-slate-600">Carregando…</p>;
  if (detail.isError) return <p className="text-sm text-red-700">Órgão não encontrado.</p>;
  if (!detail.data) return null;

  const org = detail.data.org;

  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <CardTitle>{org.nome}</CardTitle>
          <CardDescription>
            {org.slug} {org.sigla ? `· ${org.sigla}` : ''} {org.ativo ? '' : '· inativo'}
          </CardDescription>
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
              onClick={() => void updateOrg.mutateAsync({ ativo: !org.ativo })}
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
        <Card>
          <CardHeader>
            <CardTitle>Gestores</CardTitle>
            <CardDescription>Quem administra esta unidade.</CardDescription>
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

        <Card>
          <CardHeader>
            <CardTitle>Unidades</CardTitle>
            <CardDescription>Lista usada no formulário deste órgão.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <form
              className="flex items-end gap-2"
              onSubmit={async (event) => {
                event.preventDefault();
                await createUnit.mutateAsync({ nome: unitName.trim() });
                setUnitName('');
              }}
            >
              <div className="flex flex-1 flex-col gap-1">
                <Label htmlFor="unit">Nova unidade</Label>
                <Input
                  id="unit"
                  value={unitName}
                  onChange={(event) => setUnitName(event.target.value)}
                  required
                />
              </div>
              <Button type="submit" disabled={createUnit.isPending}>
                Adicionar
              </Button>
            </form>
            {createUnit.isError ? (
              <p className="text-sm text-red-700">{createUnit.error.message}</p>
            ) : null}
            <ul className="divide-y divide-slate-100">
              {(units.data ?? []).map((unit) => (
                <li key={unit.id} className="flex items-center justify-between gap-3 py-2">
                  <span className={unit.ativo ? 'text-sm text-slate-800' : 'text-sm text-slate-400'}>
                    {unit.nome}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      void updateUnit.mutateAsync({ unitId: unit.id, body: { ativo: !unit.ativo } })
                    }
                  >
                    {unit.ativo ? 'Desativar' : 'Ativar'}
                  </Button>
                </li>
              ))}
              {(units.data ?? []).length === 0 ? (
                <li className="py-2 text-sm text-slate-600">Nenhuma unidade cadastrada.</li>
              ) : null}
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Tipos de profissional</CardTitle>
          <CardDescription>Lista usada no formulário deste órgão.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <form
            className="flex max-w-lg items-end gap-2"
            onSubmit={async (event) => {
              event.preventDefault();
              await createType.mutateAsync({ nome: typeName.trim() });
              setTypeName('');
            }}
          >
            <div className="flex flex-1 flex-col gap-1">
              <Label htmlFor="type">Novo tipo</Label>
              <Input
                id="type"
                value={typeName}
                onChange={(event) => setTypeName(event.target.value)}
                required
              />
            </div>
            <Button type="submit" disabled={createType.isPending}>
              Adicionar
            </Button>
          </form>
          {createType.isError ? (
            <p className="text-sm text-red-700">{createType.error.message}</p>
          ) : null}
          <ul className="divide-y divide-slate-100">
            {(types.data ?? []).map((type) => (
              <li key={type.id} className="flex items-center justify-between gap-3 py-2">
                <span className={type.ativo ? 'text-sm text-slate-800' : 'text-sm text-slate-400'}>
                  {type.nome}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    void updateType.mutateAsync({ typeId: type.id, body: { ativo: !type.ativo } })
                  }
                >
                  {type.ativo ? 'Desativar' : 'Ativar'}
                </Button>
              </li>
            ))}
            {(types.data ?? []).length === 0 ? (
              <li className="py-2 text-sm text-slate-600">Nenhum tipo cadastrado.</li>
            ) : null}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
