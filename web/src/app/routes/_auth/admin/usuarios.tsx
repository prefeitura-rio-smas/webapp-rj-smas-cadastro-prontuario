import { createFileRoute, Link } from '@tanstack/react-router';
import { UserRound, UserRoundPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { PageHeading } from '@/components/page-heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import {
  ADMIN_USERS_PAGE_LIMIT,
  useAdminOrgs,
  useAdminUsers,
  useCreateUser,
  useDeleteUser,
  useToggleUserActive,
  useUpdateUserAccess,
} from '@/features/admin/api/queries';
import { orgCardLink } from '@/features/admin/org-card';
import { RequireRole } from '@/features/auth/require-role';
import { useAuth } from '@/features/auth/auth-provider';
import { normalizeSearch } from '@/lib/utils';
import type { AdminUser, Profile } from '@/types/api';

export const Route = createFileRoute('/_auth/admin/usuarios')({
  component: () => <RequireRole roles={['admin']}><AdminUsersPage /></RequireRole>,
});

const profileLabels: Record<Profile, string> = {
  master: 'Master',
  admin_orgao: 'Administrador de órgão',
  gestor: 'Gestor local desativado',
  preenchedor: 'Preenchedor',
};

const profileOptions: Profile[] = ['master', 'admin_orgao', 'preenchedor'];

function profileNeedsOrg(perfil: Profile): boolean {
  return perfil === 'admin_orgao';
}

function AdminUsersPage() {
  const { token } = useAuth();
  const users = useAdminUsers(token);
  const orgs = useAdminOrgs(token);
  const createUser = useCreateUser(token);
  const updateAccess = useUpdateUserAccess(token);
  const toggleActive = useToggleUserActive(token);
  const deleteUser = useDeleteUser(token);

  const activeOrgs = (orgs.data ?? []).filter((org) => org.ativo);

  const [query, setQuery] = useState('');
  const [profile, setProfile] = useState('');
  const [situation, setSituation] = useState('');

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newProfile, setNewProfile] = useState<Profile>('preenchedor');
  const [newOrgId, setNewOrgId] = useState('');
  const [createFeedback, setCreateFeedback] = useState<string | null>(null);

  const [pendingProfile, setPendingProfile] = useState<{ userId: number; perfil: Profile; orgId: string } | null>(null);
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<number | null>(null);

  const search = normalizeSearch(query);
  const visibleUsers = users.data?.filter((user) => (
    (!profile || user.perfil === profile)
    && (!situation || user.ativo === (situation === 'ativo'))
    && [user.nome ?? '', user.email].some((value) => normalizeSearch(value).includes(search))
  ));

  const newNeedsOrg = profileNeedsOrg(newProfile);

  async function handleCreateUser(event: FormEvent) {
    event.preventDefault();
    setCreateFeedback(null);
    const email = newEmail.trim();
    if (!email) return;
    if (newNeedsOrg && !newOrgId) return;
    try {
      await createUser.mutateAsync({
        email,
        nome: newName.trim() || undefined,
        perfil: newProfile,
        org_id: newNeedsOrg ? Number(newOrgId) : undefined,
      });
      setNewEmail('');
      setNewName('');
      setNewProfile('preenchedor');
      setNewOrgId('');
      setCreateFeedback('Usuário autorizado. E-mail de boas-vindas enfileirado.');
    } catch {
      // erro exibido via createUser.error
    }
  }

  function handleProfileSelect(user: AdminUser, nextProfile: Profile) {
    if (nextProfile === user.perfil) {
      if (pendingProfile?.userId === user.id) setPendingProfile(null);
      return;
    }
    const hasOrgLink = user.orgaos_administrados.length > 0 || user.orgs.length > 0;
    if (profileNeedsOrg(nextProfile) && !hasOrgLink) {
      setPendingProfile({
        userId: user.id,
        perfil: nextProfile,
        orgId: activeOrgs[0] ? String(activeOrgs[0].id) : '',
      });
      return;
    }
    if (pendingProfile?.userId === user.id) setPendingProfile(null);
    updateAccess.mutate({ userId: user.id, perfil: nextProfile });
  }

  async function handleConfirmPendingProfile(event: FormEvent) {
    event.preventDefault();
    if (!pendingProfile || !pendingProfile.orgId) return;
    try {
      await updateAccess.mutateAsync({
        userId: pendingProfile.userId,
        perfil: pendingProfile.perfil,
        org_id: Number(pendingProfile.orgId),
      });
      setPendingProfile(null);
    } catch {
      // erro exibido via updateAccess.error
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeading title="Usuários" />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-3">
            <UserRoundPlus className="size-9 shrink-0 rounded-lg bg-brand-soft p-2 text-brand" aria-hidden="true" />
            Novo usuário do painel
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void handleCreateUser(event)} className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="new-user-email">E-mail</Label>
              <Input
                id="new-user-email"
                type="email"
                placeholder="usuario@prefeitura.rio"
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-user-name">Nome (opcional)</Label>
              <Input
                id="new-user-name"
                type="text"
                placeholder="Nome completo"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-user-profile">Perfil inicial</Label>
              <Select
                id="new-user-profile"
                value={newProfile}
                onChange={(event) => {
                  const next = event.target.value as Profile;
                  setNewProfile(next);
                  if (!profileNeedsOrg(next)) {
                    setNewOrgId('');
                  } else if (!newOrgId && activeOrgs[0]) {
                    setNewOrgId(String(activeOrgs[0].id));
                  }
                }}
              >
                {profileOptions.map((option) => (
                  <option key={option} value={option}>{profileLabels[option]}</option>
                ))}
              </Select>
            </div>
            {newNeedsOrg && (
              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="new-user-org">Órgão vinculado</Label>
                <Select
                  id="new-user-org"
                  value={newOrgId}
                  onChange={(event) => setNewOrgId(event.target.value)}
                  required
                >
                  <option value="">Selecione o órgão</option>
                  {activeOrgs.map((org) => (
                    <option key={org.id} value={String(org.id)}>{org.nome}</option>
                  ))}
                </Select>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-3 border-t border-line pt-3 md:col-span-2 lg:col-span-4">
              <Button
                type="submit"
                className="w-full sm:w-fit"
                disabled={createUser.isPending || !newEmail.trim() || (newNeedsOrg && !newOrgId)}
              >
                {createUser.isPending ? 'Criando…' : 'Criar usuário'}
              </Button>
              <p className="text-xs text-muted">
                O usuário entra com a conta Google institucional que você cadastrar.
              </p>
              {createFeedback && <p role="status" className="w-full text-sm text-success">{createFeedback}</p>}
              {createUser.isError && <p role="alert" className="w-full text-sm text-error">{createUser.error.message}</p>}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Usuários do painel</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 rounded-xl border border-line bg-surface-muted p-3 sm:p-4 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-1">
              <Label htmlFor="user-search">Buscar usuário</Label>
              <Input id="user-search" type="search" placeholder="Nome ou e-mail"
                value={query} onChange={(event) => setQuery(event.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="user-profile">Perfil</Label>
              <Select id="user-profile" value={profile} onChange={(event) => setProfile(event.target.value)}>
                <option value="">Todos os perfis</option>
                {profileOptions.map((value) => <option key={value} value={value}>{profileLabels[value]}</option>)}
                <option value="gestor">{profileLabels.gestor}</option>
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
          <ul className="grid gap-3">
            {visibleUsers?.map((user) => {
              const administeredIds = new Set(user.orgaos_administrados.map((org) => org.id));
              const links = [...user.orgaos_administrados, ...user.orgs.filter((org) => !administeredIds.has(org.id))];
              const isInstitutional = user.email.toLowerCase().endsWith('@prefeitura.rio');
              const isPendingOrg = pendingProfile?.userId === user.id;
              const selectedProfile = isPendingOrg ? pendingProfile.perfil : user.perfil;
              return (
                <li key={user.id} className="grid gap-x-6 gap-y-3 rounded-xl border border-line p-3 sm:grid-cols-[minmax(0,1fr)_14rem] sm:p-4">
                  <div className="min-w-0 space-y-1 wrap-anywhere">
                    <div className="flex items-start gap-3">
                      <UserRound className="size-9 shrink-0 rounded-lg bg-brand-soft p-2 text-brand" aria-hidden="true" />
                      <div className="min-w-0">
                        <h3 className="font-semibold text-ink">{user.nome || user.email}</h3>
                        {user.nome && <p className="text-sm text-muted">{user.email}</p>}
                      </div>
                    </div>
                    <p className="text-sm text-muted">
                      <span className="font-medium text-brand">{profileLabels[user.perfil]}</span>
                      {' · '}{user.ativo ? 'Ativo' : 'Inativo'}
                      {!isInstitutional && <> · E-mail fora do domínio institucional</>}
                      {isInstitutional && user.perfil === 'preenchedor' && (
                        <> · {user.painel_autorizado ? 'Acesso ao painel autorizado' : 'Apenas formulário'}</>
                      )}
                    </p>
                    {links.length > 0 ? (
                      <ul className="flex flex-wrap gap-x-4">
                        {links.map((org) => (
                          <li key={org.id} className="min-w-0">
                            <Link to="/admin/orgaos/$orgId" params={{ orgId: String(org.id) }}
                              search={{ secao: 'gestao' }} className={orgCardLink}>
                              {org.nome} · {org.papel === 'admin_orgao' ? 'Administrador de órgão' : profileLabels.gestor}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="text-sm text-muted">Sem vínculos por órgão</p>}
                    {isPendingOrg && (
                      <form onSubmit={(event) => void handleConfirmPendingProfile(event)} className="mt-2 flex flex-wrap items-end gap-2">
                        <div className="min-w-48 flex-1 space-y-1">
                          <Label htmlFor={`pending-org-${user.id}`}>Órgão para {user.email}</Label>
                          <Select
                            id={`pending-org-${user.id}`}
                            value={pendingProfile.orgId}
                            onChange={(event) => setPendingProfile({ ...pendingProfile, orgId: event.target.value })}
                            required
                          >
                            <option value="">Selecione o órgão</option>
                            {activeOrgs.map((org) => (
                              <option key={org.id} value={String(org.id)}>{org.nome}</option>
                            ))}
                          </Select>
                        </div>
                        <Button type="submit" size="sm" disabled={updateAccess.isPending || !pendingProfile.orgId}>
                          {updateAccess.isPending ? 'Salvando…' : 'Confirmar'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setPendingProfile(null)}
                        >
                          Cancelar
                        </Button>
                      </form>
                    )}
                  </div>
                  <div className="space-y-2 rounded-lg bg-surface-muted p-3">
                    <div className="space-y-1">
                      <Label htmlFor={`profile-${user.id}`}>Tipo de perfil</Label>
                      <Select
                        id={`profile-${user.id}`}
                        aria-label={`Tipo de perfil de ${user.email}`}
                        value={selectedProfile}
                        disabled={updateAccess.isPending}
                        onChange={(event) => handleProfileSelect(user, event.target.value as Profile)}
                      >
                        {selectedProfile === 'gestor' && <option value="gestor" disabled>{profileLabels.gestor}</option>}
                        {profileOptions.map((option) => (
                          <option key={option} value={option}>{profileLabels[option]}</option>
                        ))}
                      </Select>
                      {updateAccess.isError && updateAccess.variables.userId === user.id && (
                        <p role="alert" className="text-sm text-error">{updateAccess.error.message}</p>
                      )}
                    </div>
                    {isInstitutional && user.perfil === 'preenchedor' && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="w-full"
                        disabled={updateAccess.isPending}
                        onClick={() => updateAccess.mutate({ userId: user.id, painel_autorizado: !user.painel_autorizado })}
                      >
                        {user.painel_autorizado ? 'Retirar autorização' : 'Autorizar no painel'}
                      </Button>
                    )}
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        disabled={toggleActive.isPending}
                        onClick={() => toggleActive.mutate({ userId: user.id, ativo: !user.ativo })}
                      >
                        {user.ativo ? 'Desativar' : 'Reativar'}
                      </Button>
                      {confirmDeleteUserId === user.id ? (
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={deleteUser.isPending}
                          onClick={() => {
                            deleteUser.mutate(user.id, {
                              onSuccess: () => setConfirmDeleteUserId(null),
                            });
                          }}
                        >
                          Confirmar
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteUserId(user.id)}
                        >
                          Excluir
                        </Button>
                      )}
                    </div>
                    {toggleActive.isError && toggleActive.variables.userId === user.id && (
                      <p role="alert" className="text-xs text-error">{toggleActive.error.message}</p>
                    )}
                    {deleteUser.isError && deleteUser.variables === user.id && (
                      <p role="alert" className="text-xs text-error">{deleteUser.error.message}</p>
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
