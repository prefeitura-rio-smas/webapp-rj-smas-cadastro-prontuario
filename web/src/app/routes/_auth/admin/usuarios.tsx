import { createFileRoute, Link } from '@tanstack/react-router';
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
  useAdminUsers,
  useCreateUser,
  useSetUserPassword,
  useUpdateUserRole,
} from '@/features/admin/api/queries';
import { orgCardLink } from '@/features/admin/org-card';
import { RequireRole } from '@/features/auth/require-role';
import { useAuth } from '@/features/auth/auth-provider';
import { normalizeSearch } from '@/lib/utils';
import type { DbRole, Profile } from '@/types/api';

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
  const { token } = useAuth();
  const users = useAdminUsers(token);
  const createUser = useCreateUser(token);
  const updateRole = useUpdateUserRole(token);
  const setUserPassword = useSetUserPassword(token);

  const [query, setQuery] = useState('');
  const [profile, setProfile] = useState('');
  const [situation, setSituation] = useState('');

  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<DbRole>('preenchedor');
  const [newPassword, setNewPassword] = useState('');
  const [createFeedback, setCreateFeedback] = useState<string | null>(null);

  const [editingPasswordUserId, setEditingPasswordUserId] = useState<number | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [passwordSavedUserId, setPasswordSavedUserId] = useState<number | null>(null);

  const search = normalizeSearch(query);
  const visibleUsers = users.data?.filter((user) => (
    (!profile || user.perfil === profile)
    && (!situation || user.ativo === (situation === 'ativo'))
    && [user.nome ?? '', user.email].some((value) => normalizeSearch(value).includes(search))
  ));

  async function handleCreateUser(event: FormEvent) {
    event.preventDefault();
    setCreateFeedback(null);
    const email = newEmail.trim();
    if (!email || newPassword.length < 6) return;
    try {
      await createUser.mutateAsync({
        email,
        nome: newName.trim() || undefined,
        role: newRole,
        password: newPassword,
      });
      setNewEmail('');
      setNewName('');
      setNewRole('preenchedor');
      setNewPassword('');
      setCreateFeedback('Usuário criado com sucesso.');
    } catch {
      // erro exibido via createUser.error
    }
  }

  async function handleResetPassword(event: FormEvent, userId: number) {
    event.preventDefault();
    if (resetPassword.length < 6) return;
    try {
      await setUserPassword.mutateAsync({ userId, password: resetPassword });
      setEditingPasswordUserId(null);
      setResetPassword('');
      setPasswordSavedUserId(userId);
    } catch {
      // erro exibido via setUserPassword.error
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeading title="Usuários" />

      <Card>
        <CardHeader>
          <CardTitle>Novo usuário do painel</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void handleCreateUser(event)} className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="new-user-email">E-mail</Label>
              <Input
                id="new-user-email"
                type="email"
                placeholder="usuario@exemplo.gov.br"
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
              <Label htmlFor="new-user-password">Senha inicial</Label>
              <Input
                id="new-user-password"
                type="password"
                minLength={6}
                placeholder="Mínimo 6 caracteres"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="new-user-role">Perfil inicial</Label>
              <Select
                id="new-user-role"
                value={newRole}
                onChange={(event) => setNewRole(event.target.value === 'admin' ? 'admin' : 'preenchedor')}
              >
                <option value="preenchedor">Padrão / Gestor / Admin de órgão</option>
                <option value="admin">Master</option>
              </Select>
            </div>
            <div className="flex flex-wrap items-center gap-3 md:col-span-2 lg:col-span-4">
              <Button type="submit" disabled={createUser.isPending || newPassword.length < 6 || !newEmail.trim()}>
                {createUser.isPending ? 'Criando…' : 'Criar usuário'}
              </Button>
              {createFeedback && <p role="status" className="text-sm text-success">{createFeedback}</p>}
              {createUser.isError && <p role="alert" className="text-sm text-error">{createUser.error.message}</p>}
            </div>
          </form>
        </CardContent>
      </Card>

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
              const editingPassword = editingPasswordUserId === user.id;
              return (
                <li key={user.id} className="grid gap-x-6 gap-y-3 py-4 sm:grid-cols-[minmax(0,1fr)_13rem]">
                  <div className="min-w-0 space-y-1 wrap-anywhere">
                    <h2 className="font-semibold text-ink">{user.nome || user.email}</h2>
                    {user.nome && <p className="text-sm text-muted">{user.email}</p>}
                    <p className="text-sm text-muted">
                      <span className="font-medium text-brand">{profileLabels[user.perfil]}</span>
                      {' · '}{user.ativo ? 'Ativo' : 'Inativo'}
                      {user.tem_senha !== undefined && (
                        <>
                          {' · '}
                          <span>{user.tem_senha ? 'Senha definida' : 'Sem senha'}</span>
                        </>
                      )}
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
                    {passwordSavedUserId === user.id && (
                      <p role="status" className="text-xs font-medium text-success">Senha atualizada.</p>
                    )}
                    {editingPassword && (
                      <form onSubmit={(event) => void handleResetPassword(event, user.id)} className="mt-2 flex flex-wrap items-end gap-2">
                        <div className="min-w-48 flex-1 space-y-1">
                          <Label htmlFor={`password-${user.id}`}>Nova senha de {user.email}</Label>
                          <Input
                            id={`password-${user.id}`}
                            type="password"
                            minLength={8}
                            placeholder="Mínimo 8 caracteres"
                            value={resetPassword}
                            onChange={(event) => setResetPassword(event.target.value)}
                            required
                          />
                        </div>
                        <Button type="submit" size="sm" disabled={setUserPassword.isPending || resetPassword.length < 6}>
                          {setUserPassword.isPending ? 'Salvando…' : 'Salvar senha'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingPasswordUserId(null);
                            setResetPassword('');
                          }}
                        >
                          Cancelar
                        </Button>
                        {setUserPassword.isError && setUserPassword.variables.userId === user.id && (
                          <p role="alert" className="w-full text-xs text-error">{setUserPassword.error.message}</p>
                        )}
                      </form>
                    )}
                  </div>
                  <div className="space-y-2">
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
                    {!editingPassword && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full"
                        onClick={() => {
                          setPasswordSavedUserId(null);
                          setEditingPasswordUserId(user.id);
                          setResetPassword('');
                        }}
                      >
                        {user.tem_senha ? 'Redefinir senha' : 'Definir senha'}
                      </Button>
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
