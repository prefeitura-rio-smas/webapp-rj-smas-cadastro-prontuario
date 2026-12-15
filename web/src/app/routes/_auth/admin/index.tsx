import { createFileRoute, Link, useLocation } from '@tanstack/react-router';
import { Building2, ChevronRight, ClipboardList, Settings2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';

import { PageHeading } from '@/components/page-heading';
import { administeredOrgsLabel } from '@/components/profile-navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-provider';
import { useAdminOrgs, useCreateOrg } from '@/features/admin/api/queries';
import { orgSectionControl, orgSectionIdle, orgSections } from '@/features/admin/org-sections';
import { cn, normalizeSearch } from '@/lib/utils';
import type { Me } from '@/types/api';

export const Route = createFileRoute('/_auth/admin/')({
  component: AdminOrgsPage,
});

function AdminOrgsPage() {
  const { me } = useAuth();

  return me?.role === 'admin' ? <MasterOrgsPage /> : me && <OrgAdminPage me={me} />;
}

function OrgAdminPage({ me }: { me: Me }) {
  const administered = me.orgaos_administrados ?? [];
  const administeredIds = new Set(administered.map((org) => org.id));
  const orgs = [...administered, ...me.orgs.filter((org) => !administeredIds.has(org.id))];

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-line bg-brand-soft px-4 py-5 sm:px-6 sm:py-6">
        <PageHeading title={administeredOrgsLabel(administered)} />
      </div>
      {orgs.length === 0 ? (
        <Card><CardContent className="text-sm text-muted">Nenhum órgão vinculado à sua conta.</CardContent></Card>
      ) : (
        <ul aria-label="Órgãos vinculados" className="space-y-3">
          {orgs.map((org) => {
            const canAdminister = administeredIds.has(org.id);
            return (
              <li key={org.id}>
                <Card className="flex flex-col overflow-hidden md:flex-row md:items-center md:justify-between">
                  <CardHeader className="min-w-0 flex-row items-start gap-3 border-0 sm:items-center">
                    <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                      <Building2 className="size-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <CardTitle className="wrap-anywhere text-ink">{org.nome}</CardTitle>
                      <p className="mt-1 text-sm text-muted">
                        {canAdminister ? 'Administração do órgão' : 'Gestão de solicitações'}
                      </p>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2 border-t border-line bg-surface-muted py-3 sm:flex-row sm:py-3 md:shrink-0 md:border-0 md:bg-surface">
                    {canAdminister && (
                      <Link to="/admin/orgaos/$orgId" params={{ orgId: String(org.id) }}
                        className={cn(orgSectionControl, 'justify-center border-action bg-action text-on-action hover:bg-action-hover')}>
                        <Settings2 className="size-4 shrink-0" aria-hidden="true" />
                        Administrar órgão
                      </Link>
                    )}
                    <Link to="/admin/solicitacoes" search={{ orgId: org.id }}
                      className={cn(orgSectionControl, orgSectionIdle, 'justify-center')}>
                      <ClipboardList className="size-4 shrink-0" aria-hidden="true" />
                      Ver solicitações
                    </Link>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function MasterOrgsPage() {
  const { token } = useAuth();
  const hash = useLocation({ select: (location) => location.hash });
  const createPanel = useRef<HTMLDivElement>(null);
  const orgs = useAdminOrgs(token);
  const createOrg = useCreateOrg(token);
  const [nome, setNome] = useState('');
  const [sigla, setSigla] = useState('');
  const [query, setQuery] = useState('');
  const [situation, setSituation] = useState('');
  const search = normalizeSearch(query);
  const visibleOrgs = orgs.data?.filter((org) => (
    (!situation || org.ativo === (situation === 'ativo'))
    && [org.nome, org.sigla ?? '', org.slug].some((value) => normalizeSearch(value).includes(search))
  ));

  useEffect(() => {
    if (hash === 'novo-orgao') createPanel.current?.focus({ preventScroll: true });
  }, [hash]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    createOrg.mutate({
      nome: nome.trim(),
      sigla: sigla.trim() || undefined,
    }, {
      onSuccess: () => {
        setNome('');
        setSigla('');
      },
    });
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="lg:col-span-2"><PageHeading title="Órgãos" /></div>
      <Card className="lg:col-start-1 lg:row-start-2">
        <CardHeader>
          <CardTitle>Órgãos cadastrados</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <div className="space-y-1">
              <Label htmlFor="org-search">Buscar órgão</Label>
              <Input id="org-search" type="search" placeholder="Nome, sigla ou slug"
                value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="org-situation">Situação</Label>
              <Select id="org-situation" value={situation} onChange={(event) => setSituation(event.target.value)}>
                <option value="">Todos os órgãos</option>
                <option value="ativo">Ativos</option>
                <option value="inativo">Inativos</option>
              </Select>
            </div>
          </div>
          {orgs.isLoading && <Spinner label="Carregando órgãos…" />}
          {orgs.isError && <p role="alert" className="text-sm text-error">Falha ao carregar os órgãos.</p>}
          <ul className="divide-y divide-line">
            {visibleOrgs?.map((org) => (
              <li key={org.id} className="space-y-2 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold wrap-anywhere text-ink">{org.nome}</h3>
                    <p className="text-xs wrap-anywhere text-muted">{[org.sigla, org.slug].filter(Boolean).join(' · ')}</p>
                  </div>
                  <span className={org.ativo ? 'text-sm text-success' : 'text-sm text-muted'}>
                    {org.ativo ? 'Ativo' : 'Inativo'}
                  </span>
                </div>
                <nav aria-label={`Seções de ${org.nome}`} className="flex flex-wrap gap-2">
                  {orgSections.map(({ id: secao, label }) => (
                    <Link key={secao} to="/admin/orgaos/$orgId" params={{ orgId: String(org.id) }}
                      search={{ secao }} className={cn(orgSectionControl, orgSectionIdle)}>
                      <span>{label}</span>
                      <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                    </Link>
                  ))}
                </nav>
              </li>
            ))}
          </ul>
          {visibleOrgs?.length === 0 && (
            <p className="text-sm text-muted">
              {orgs.data?.length ? 'Nenhum órgão encontrado para os filtros atuais.' : 'Nenhum órgão cadastrado ainda.'}
            </p>
          )}
        </CardContent>
      </Card>

      <Card id="novo-orgao" ref={createPanel} className="self-start" tabIndex={-1}>
        <CardHeader>
          <CardTitle>Novo órgão</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="flex flex-col gap-3" onSubmit={onSubmit}>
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
            {createOrg.isError && <p role="alert" className="text-sm text-error">{createOrg.error.message}</p>}
            <Button type="submit" disabled={createOrg.isPending}>
              {createOrg.isPending ? 'Criando…' : 'Criar órgão'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
