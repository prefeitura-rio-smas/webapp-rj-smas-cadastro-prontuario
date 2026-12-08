import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';

import { PageHeading } from '@/components/page-heading';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { ADMIN_USERS_PAGE_LIMIT, useAdminUsers, useUpdateUserRole } from '@/features/admin/api/queries';
import { orgCardLink } from '@/features/admin/org-card';
import { RequireRole } from '@/features/auth/require-role';
import { useAuth } from '@/features/auth/auth-provider';
import { resolvePanelToken } from '@/features/auth/panel-access';
import { normalizeSearch } from '@/lib/utils';
import type { Profile } from '@/types/api';

export const Route = createFileRoute('/_auth/admin/usuarios')({
  component: () => <RequireRole roles={['admin']}><AdminUsersPage /></RequireRole>,
});

const profileLabels: Record<Profile, string> = {
  master: 'Master',
  admin_orgao: 'Administrador de órgão',
  gestor: 'Gestor local',
  preenchedor: 'Preenchedor',
};

function AdminUsersPage() {
  const { me, token } = useAuth();
  const panelToken = resolvePanelToken(me, token);
  const users = useAdminUsers(panelToken);
  const updateRole = useUpdateUserRole(panelToken);
  const [query, setQuery] = useState('');
  const [profile, setProfile] = useState('');
  const [situation, setSituation] = useState('');
  const search = normalizeSearch(query);
  const visibleUsers = users.data?.filter((user) => (
    (!profile || user.perfil === profile)
    && (!situation || user.ativo === (situation === 'ativo'))
    && [user.nome ?? '', user.email].some((value) => normalizeSearch(value).includes(search))
  ));

  return (
    <div className="flex flex-col gap-6">
      <PageHeading title="Usuários" />
      <Card>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-1">
              <Label htmlFor="user-search">Buscar usuário</Label>
              <Input id="user-search" type="search" placeholder="Nome ou e-mail"
                value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="user-profile">Perfil</Label>
              <Select id="user-profile" value={profile} onChange={(event) => setProfile(event.target.value)}>
                <option value="">Todos os perfis</option>
                {Object.entries(profileLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="user-situation">Situação</Label>
              <Select id="user-situation" value={situation} onChange={(event) => setSituation(event.target.value)}>
                <option value="">Todos os usuários</option>
                <option value="ativo">Ativos</option>
                <option value="inativo">Inativos</option>
              </Select>
            </div>
          </div>
          {users.isLoading && <Spinner label="Carregando usuários…" />}
          {users.isError && <p role="alert" className="text-sm text-error">Falha ao carregar usuários.</p>}
          {users.data && users.data.length >= ADMIN_USERS_PAGE_LIMIT && (
            <p className="text-sm text-muted">A busca e os filtros consideram os {ADMIN_USERS_PAGE_LIMIT} usuários carregados em ordem de e-mail.</p>
          )}
          <ul className="divide-y divide-line">
            {visibleUsers?.map((user) => {
              const administeredIds = new Set(user.orgaos_administrados.map((org) => org.id));
              const links = [...user.orgaos_administrados, ...user.orgs.filter((org) => !administeredIds.has(org.id))];
              return (
                <li key={user.id} className="grid gap-x-6 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
                  <div className="min-w-0 space-y-1 wrap-anywhere">
                    <h2 className="font-semibold text-ink">{user.nome || user.email}</h2>
                    {user.nome && <p className="text-sm text-muted">{user.email}</p>}
                    <p className="text-sm text-muted">
                      <span className="font-medium text-brand">{profileLabels[user.perfil]}</span>
                      {' · '}{user.ativo ? 'Ativo' : 'Inativo'}
                    </p>
                    {links.length > 0 ? (
                      <ul className="flex flex-wrap gap-x-4">
                        {links.map((org) => (
                          <li key={org.id} className="min-w-0">
                            <Link to="/admin/orgaos/$orgId" params={{ orgId: String(org.id) }}
                              search={{ secao: 'gestao' }} className={orgCardLink}>
                              {org.nome} · {org.papel === 'admin_orgao' ? 'Administrador de órgão' : 'Gestor'}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="text-sm text-muted">Sem vínculos por órgão</p>}
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`master-${user.id}`}>Acesso Master</Label>
                    <Select id={`master-${user.id}`} aria-label={`Acesso Master de ${user.email}`}
                      value={user.role} disabled={updateRole.isPending} onChange={(event) =>
                        updateRole.mutate({ userId: user.id, role: event.target.value === 'admin' ? 'admin' : 'preenchedor' })}>
                      <option value="preenchedor">Sem acesso Master</option>
                      <option value="admin">Master</option>
                    </Select>
                    {updateRole.isError && updateRole.variables.userId === user.id && (
                      <p role="alert" className="text-sm text-error">{updateRole.error.message}</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {visibleUsers?.length === 0 && (
            <p className="text-sm text-muted">
              {users.data?.length ? 'Nenhum usuário encontrado para os filtros atuais.' : 'Nenhum usuário ainda.'}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
