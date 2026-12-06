import { createFileRoute, Link, useLocation } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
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
import { resolvePanelMe, resolvePanelToken } from '@/features/auth/panel-access';
import { useAdminOrgs, useCreateOrg } from '@/features/admin/api/queries';
import { OrgCard, orgCardLink } from '@/features/admin/org-card';
import { orgSectionControl, orgSectionIdle, orgSections } from '@/features/admin/org-sections';
import { cn, normalizeSearch } from '@/lib/utils';
import type { Me } from '@/types/api';

export const Route = createFileRoute('/_auth/admin/')({
  component: AdminOrgsPage,
});

function AdminOrgsPage() {
  const { me } = useAuth();
  const panelMe = resolvePanelMe(me);

  return panelMe.role === 'admin' ? <MasterOrgsPage /> : <OrgAdminPage me={panelMe} />;
}

function OrgAdminPage({ me }: { me: Me }) {
  const administered = me.orgaos_administrados ?? [];
  const administeredIds = new Set(administered.map((org) => org.id));
  const orgs = [...administered, ...me.orgs.filter((org) => !administeredIds.has(org.id))];

  return (
    <div className="space-y-5">
      <PageHeading title={administeredOrgsLabel(administered)} />
      {orgs.length === 0 && (
        <Card><CardContent className="text-sm text-muted">Nenhum órgão vinculado.</CardContent></Card>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {orgs.map((org) => (
          <OrgCard key={org.id} name={org.nome}>
            {administeredIds.has(org.id) && (
              <Link to="/admin/orgaos/$orgId" params={{ orgId: String(org.id) }} className={orgCardLink}>
                Administrar órgão
              </Link>
            )}
            <Link to="/admin/solicitacoes" search={{ orgId: org.id }} className={orgCardLink}>
              Ver solicitações
            </Link>
          </OrgCard>
        ))}
      </div>
    </div>
  );
}

function MasterOrgsPage() {
  const { me, token } = useAuth();
  const panelToken = resolvePanelToken(me, token);
  const hash = useLocation({ select: (location) => location.hash });
  const createPanel = useRef<HTMLDivElement>(null);
  const orgs = useAdminOrgs(panelToken);
  const createOrg = useCreateOrg(panelToken);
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
