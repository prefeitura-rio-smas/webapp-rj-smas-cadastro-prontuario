import { createFileRoute, Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/features/auth/auth-provider';
import { useAdminOrgs, useCreateOrg } from '@/features/admin/api/queries';

export const Route = createFileRoute('/_auth/admin/')({
  component: AdminOrgsPage,
});

function AdminOrgsPage() {
  const { token } = useAuth();
  const orgs = useAdminOrgs(token);
  const createOrg = useCreateOrg(token);
  const [slug, setSlug] = useState('');
  const [nome, setNome] = useState('');
  const [sigla, setSigla] = useState('');

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await createOrg.mutateAsync({
      slug: slug.trim().toLowerCase(),
      nome: nome.trim(),
      sigla: sigla.trim() || undefined,
    });
    setSlug('');
    setNome('');
    setSigla('');
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <Card>
        <CardHeader>
          <CardTitle>Órgãos</CardTitle>
        </CardHeader>
        <CardContent>
          {orgs.isLoading ? <p className="text-sm text-slate-600">Carregando…</p> : null}
          {orgs.isError ? <p className="text-sm text-red-700">Falha ao carregar os órgãos.</p> : null}
          <ul className="divide-y divide-slate-100">
            {(orgs.data ?? []).map((org) => (
              <li key={org.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">{org.nome}</p>
                  <p className="text-xs text-slate-500">
                    {org.slug} {org.sigla ? `· ${org.sigla}` : ''}{' '}
                    {org.ativo ? '' : '· inativo'}
                  </p>
                </div>
                <Link
                  to="/admin/orgaos/$orgId"
                  params={{ orgId: String(org.id) }}
                  className="text-sm font-medium text-sky-700 hover:underline"
                >
                  Abrir
                </Link>
              </li>
            ))}
          </ul>
          {!orgs.isLoading && (orgs.data ?? []).length === 0 ? (
            <p className="text-sm text-slate-600">Nenhum órgão cadastrado ainda.</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Novo órgão</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-3" onSubmit={onSubmit}>
            <div className="flex flex-col gap-1">
              <Label htmlFor="slug">Slug</Label>
              <Input
                id="slug"
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                placeholder="smas"
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="nome">Nome</Label>
              <Input
                id="nome"
                value={nome}
                onChange={(event) => setNome(event.target.value)}
                placeholder="Secretaria Municipal de Assistência Social"
                required
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="sigla">Sigla (opcional)</Label>
              <Input id="sigla" value={sigla} onChange={(event) => setSigla(event.target.value)} />
            </div>
            {createOrg.isError ? (
              <p className="text-sm text-red-700">{createOrg.error.message}</p>
            ) : null}
            <Button type="submit" disabled={createOrg.isPending}>
              {createOrg.isPending ? 'Criando…' : 'Criar órgão'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
