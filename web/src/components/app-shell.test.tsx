import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { routeTree } from '@/app/routeTree.gen';
import { useAuth } from '@/features/auth/auth-provider';
import type { AdminUser, AuditEventRecord, ExportAuditRecord, Me, Org, OrgMembership, RequestRecord } from '@/types/api';

vi.mock('@/features/auth/auth-provider', () => ({ useAuth: vi.fn() }));
vi.mock('@tanstack/react-router-devtools', () => ({ TanStackRouterDevtools: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function createTestQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
}

function renderSession(
  profile: Pick<Me, 'role' | 'perfil'> & Partial<Pick<Me, 'orgs' | 'orgaos_administrados' | 'pode_solicitar_para_qualquer_orgao'>>,
  path = '/',
  queryClient = createTestQueryClient(),
  token: string | null = null,
) {
  const email = 'teste@prefeitura.rio';
  const signOut = vi.fn().mockResolvedValue(undefined);
  vi.mocked(useAuth).mockReturnValue({
    user: { email } as NonNullable<ReturnType<typeof useAuth>['user']>,
    me: { email, nome: null, orgs: [], ...profile },
    token,
    canSignIn: true,
    isGoogleConfigured: false,
    oneTapFallback: false,
    isLoading: false,
    error: null,
    rejectedEmail: null, loginWithEmail: vi.fn(), clearRejection: vi.fn(),
    exchangeWorkspaceTicket: vi.fn(),
    promptGoogle: vi.fn(),
    signOut,
  });

  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, signOut };
}

const managedOrg: OrgMembership = { id: 1, nome: 'Órgão A', slug: 'org-a', papel: 'gestor' };
const administeredOrg: OrgMembership = { id: 2, nome: 'Órgão B', slug: 'org-b', papel: 'admin_orgao' };
const otherAdministeredOrg: OrgMembership = { id: 3, nome: 'Órgão C', slug: 'org-c', papel: 'admin_orgao' };
const request: RequestRecord = {
  id: 1, protocolo: 'PRT-1', org_id: 1, org_nome: 'Órgão A',
  unit_id: 1, unit_nome: 'Unidade A', professional_type_id: 1,
  professional_type_nome: 'Educador Social', tipo_solicitacao: 'Cadastro',
  nome_completo: 'Profissional Teste', nome_social: null, email: 'teste@example.com',
  cpf: null, status: 'PENDENTE', email_enviado: null, feito_por: null,
  created_by_email: 'teste@example.com', created_at: '', updated_at: '',
};

it.each<{ profile: Parameters<typeof renderSession>[0]; path: string; heading: string; links: string[] }>([
  {
    profile: { role: 'admin', perfil: 'master' }, path: '/', heading: 'Painel Master',
    links: ['Órgãos', 'Usuários', 'Solicitações', 'Auditoria'],
  },
  {
    profile: { role: 'preenchedor', perfil: 'admin_orgao' }, path: '/admin/painel',
    heading: 'Painel de administração', links: ['Solicitações'],
  },
  {
    profile: { role: 'gestor', perfil: 'admin_orgao', orgaos_administrados: [administeredOrg] },
    path: '/admin/painel', heading: 'Painel de administração', links: ['Solicitações'],
  },
  {
    profile: { role: 'gestor', perfil: 'admin_orgao', orgaos_administrados: [administeredOrg, otherAdministeredOrg] },
    path: '/admin/painel', heading: 'Painel de administração', links: ['Solicitações'],
  },
])('abre o início do perfil e preserva os destinos do menu para $profile', async ({ profile, path, heading, links }) => {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['admin-orgs', null], []);
  queryClient.setQueryData(['requests', null], []);
  queryClient.setQueryData(['admin-units', 2, null], []);
  queryClient.setQueryData(['admin-types', 2, null], []);
  const { router } = renderSession(profile, '/', queryClient);

  expect(await screen.findByRole('heading', { name: heading, level: 1 })).toBeVisible();
  expect(router.history.location.href).toBe(path);
  expect(screen.getByRole('link', { name: /Gestão de Solicitações de Acesso/ })).toHaveAttribute('href', path);
  const nav = within(await screen.findByRole('navigation', { name: 'Navegação principal' }));
  const main = within(screen.getByRole('main'));
  const destinations = nav.getAllByRole('link');
  expect(destinations.map((link) => link.textContent)).toEqual(['Início', ...links, 'Nova solicitação']);
  if (profile.role === 'admin') {
    expect(nav.getByRole('link', { name: 'Início', current: 'page' })).toBeVisible();
    expect(main.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '/admin/solicitacoes', '/admin#novo-orgao', '/admin/usuarios',
    ]);
  } else if (profile.perfil === 'admin_orgao') {
    expect(nav.getByRole('link', { name: 'Início', current: 'page' })).toBeVisible();
    expect(main.queryByRole('combobox', { name: 'Tipo de solicitação' })).not.toBeInTheDocument();
  }
});

const activeOrg: Org = { ...managedOrg, sigla: 'ATV', ativo: true };
const inactiveOrg: Org = { id: 2, slug: 'arquivado', nome: 'Órgão inativo', sigla: 'INA', ativo: false };

it('mostra os totais de órgãos e da fila no início do Master', async () => {
  const user = userEvent.setup();
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['admin-orgs', null], [activeOrg, inactiveOrg]);
  queryClient.setQueryData(['requests', null], [
    request,
    { ...request, status: 'EM_ANDAMENTO' },
    { ...request, status: 'FEITO' },
    { ...request, status: 'CANCELADO' },
  ]);
  renderSession({ role: 'admin' }, '/', queryClient);

  const main = within(await screen.findByRole('main'));
  expect(main.getByRole('heading', { name: 'Painel Master' })).toBeVisible();
  for (const [label, value] of [
    ['Ativos', '1'], ['Inativos', '1'], ['Pendentes', '1'], ['Em andamento', '1'], ['Concluídas', '1'], ['Total carregado', '4'],
  ]) {
    expect(main.getByText(label).nextElementSibling).toHaveTextContent(value);
  }

  await user.click(main.getByRole('link', { name: 'Cadastro de órgãos' }));
  expect((await main.findByRole('heading', { name: 'Novo órgão' })).closest('#novo-orgao')).toHaveFocus();
  await user.tab();
  expect(main.getByRole('textbox', { name: 'Nome' })).toHaveFocus();
});

it('busca e filtra órgãos, mantém a criação na lista e oferece os quatro links diretos', async () => {
  const user = userEvent.setup();
  const token = 'token-master';
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const orgs = [activeOrg, inactiveOrg];
  queryClient.setQueryData(['admin-orgs', token], orgs.slice());
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body));
      const org = { id: 3, slug: 'novo', ativo: true, ...body };
      orgs.push(org);
      return Response.json(org, { status: 201 });
    }
    return Response.json(orgs);
  });
  vi.stubGlobal('fetch', fetchMock);
  renderSession({ role: 'admin' }, '/admin', queryClient, token);

  const orgNav = within(await screen.findByRole('navigation', { name: 'Seções de Órgão A' }));
  for (const [label, section] of [
    ['Unidades', 'unidades'], ['Tipos de profissional', 'profissoes'], ['Formulário', 'formulario'], ['Equipe e órgão', 'gestao'],
  ]) {
    expect(orgNav.getByRole('link', { name: label })).toHaveAttribute('href', `/admin/orgaos/1?secao=${section}`);
  }
  expect(screen.getByRole('heading', { name: 'Órgão inativo' })).toBeVisible();
  const search = screen.getByRole('searchbox', { name: 'Buscar órgão' });
  await user.type(search, 'orgao a');
  expect(screen.queryByRole('heading', { name: 'Órgão inativo' })).not.toBeInTheDocument();
  await user.clear(search);
  await user.type(search, 'ATV');
  expect(screen.getByRole('heading', { name: 'Órgão A' })).toBeVisible();
  const situation = screen.getByRole('combobox', { name: 'Situação' });
  await user.selectOptions(situation, 'inativo');
  expect(screen.getByText('Nenhum órgão encontrado para os filtros atuais.')).toBeVisible();
  await user.clear(search);
  await user.type(search, 'arquivado');
  expect(screen.getByRole('heading', { name: 'Órgão inativo' })).toBeVisible();
  await user.clear(search);
  await user.selectOptions(situation, '');
  await user.type(screen.getByRole('textbox', { name: 'Nome' }), 'Novo órgão de teste');
  await user.type(screen.getByRole('textbox', { name: 'Sigla (opcional)' }), 'NOVO');
  await user.click(screen.getByRole('button', { name: 'Criar órgão' }));
  expect(await screen.findByRole('heading', { name: 'Novo órgão de teste' })).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/admin\/orgs$/),
    expect.objectContaining({ method: 'POST', body: JSON.stringify({ nome: 'Novo órgão de teste', sigla: 'NOVO' }) }));
});

it('filtra usuários, deduplica vínculos e atualiza o perfil Master pela resposta', async () => {
  const user = userEvent.setup();
  const token = 'token-master';
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const local: AdminUser = {
    id: 10, nome: 'João Teste', email: 'joao@prefeitura.rio', role: 'preenchedor',
    perfil: 'admin_orgao', ativo: true,
    orgs: [managedOrg, { ...administeredOrg, papel: 'gestor' }], orgaos_administrados: [administeredOrg],
  };
  const inactive: AdminUser = {
    id: 11, nome: null, email: 'inativo@prefeitura.rio', role: 'preenchedor', perfil: 'preenchedor',
    ativo: false, orgs: [], orgaos_administrados: [],
  };
  const users = [local, inactive];
  queryClient.setQueryData(['admin-users', token], users.slice());
  queryClient.setQueryData(['admin-orgs', token], [activeOrg]);
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      users[0] = { ...local, role: 'admin', perfil: 'master', orgs: [], orgaos_administrados: [] };
      return Response.json(users[0]);
    }
    return Response.json(users);
  });
  vi.stubGlobal('fetch', fetchMock);
  renderSession({ role: 'admin' }, '/admin/usuarios', queryClient, token);

  expect(await screen.findByText('Administrador de órgão', { selector: 'span' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Órgão B · Administrador de órgão' })).toHaveAttribute('href', '/admin/orgaos/2?secao=gestao');
  expect(screen.queryByRole('link', { name: 'Órgão B · Gestor local desativado' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Órgão A · Gestor local desativado' })).toHaveAttribute('href', '/admin/orgaos/1?secao=gestao');
  const initialProfile = screen.getByRole('combobox', { name: 'Perfil inicial' });
  expect(within(initialProfile).getAllByRole('option').map((option) => option.textContent)).toEqual([
    'Master', 'Administrador de órgão', 'Preenchedor',
  ]);
  const search = screen.getByRole('searchbox', { name: 'Buscar usuário' });
  await user.type(search, 'joao teste');
  expect(screen.getByRole('heading', { name: 'João Teste' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: inactive.email })).not.toBeInTheDocument();
  await user.clear(search);
  await user.type(search, 'inativo@');
  const situation = screen.getByRole('combobox', { name: 'Situação' });
  await user.selectOptions(situation, 'inativo');
  expect(screen.getByRole('heading', { name: inactive.email })).toBeVisible();
  await user.clear(search);
  await user.selectOptions(situation, '');
  const profile = screen.getByRole('combobox', { name: 'Perfil' });
  await user.selectOptions(profile, 'admin_orgao');
  expect(screen.queryByRole('heading', { name: inactive.email })).not.toBeInTheDocument();
  const profileSelect = screen.getByRole('combobox', { name: `Tipo de perfil de ${local.email}` });
  expect(within(profileSelect).getAllByRole('option').map((option) => option.textContent)).toEqual([
    'Master', 'Administrador de órgão', 'Preenchedor',
  ]);
  await user.selectOptions(profileSelect, 'master');
  expect(await screen.findByText('Nenhum usuário encontrado para os filtros atuais.')).toBeVisible();
  await user.selectOptions(profile, 'master');
  expect(screen.getByRole('combobox', { name: `Tipo de perfil de ${local.email}` })).toHaveValue('master');
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/admin\/users\/10$/),
    expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ perfil: 'master' }) }));
});

it('permite ao Master autorizar no painel uma conta já usada no formulário', async () => {
  const user = userEvent.setup();
  const queryClient = createTestQueryClient();
  const requester: AdminUser = {
    id: 21, email: 'solicitante@prefeitura.rio', nome: null, role: 'preenchedor', perfil: 'preenchedor',
    ativo: true, orgs: [], orgaos_administrados: [], painel_autorizado: false,
  };
  const token = 'token-master';
  queryClient.setQueryData(['admin-users', token], [requester]);
  queryClient.setQueryData(['admin-orgs', token], []);
  const authorized = { ...requester, painel_autorizado: true };
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
    Response.json(init?.method === 'PATCH' ? authorized : [authorized]));
  vi.stubGlobal('fetch', fetchMock);
  renderSession({ role: 'admin' }, '/admin/usuarios', queryClient, token);

  await user.click(await screen.findByRole('button', { name: 'Autorizar no painel' }));
  expect(await screen.findByRole('button', { name: 'Retirar autorização' })).toBeVisible();
  expect(fetchMock).toHaveBeenCalledWith(
    expect.stringMatching(/\/admin\/users\/21$/),
    expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ painel_autorizado: true }) }),
  );
  expect(screen.queryByLabelText(/CPF|Senha/)).not.toBeInTheDocument();
});

it('avisa sobre o alcance da lista de usuários mesmo quando a busca não encontra registros', async () => {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['admin-users', null], Array.from({ length: 500 }, (_, id): AdminUser => ({
    id, email: `pessoa${id}@example.test`, nome: null, role: 'preenchedor', perfil: 'preenchedor',
    ativo: true, orgs: [], orgaos_administrados: [],
  })));
  renderSession({ role: 'admin' }, '/admin/usuarios', queryClient);

  await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Perfil' }), 'master');
  expect(screen.getByText(/500 usuários carregados/)).toBeVisible();
  expect(screen.getByText('Nenhum usuário encontrado para os filtros atuais.')).toBeVisible();
});

it('abre a fila Master com todos os registros e preserva órgão e tipo ao combinar filtros', async () => {
  const user = userEvent.setup();
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['admin-orgs', null], [activeOrg, inactiveOrg]);
  queryClient.setQueryData(['requests', null], [
    request,
    { ...request, id: 2, org_id: 2, org_nome: inactiveOrg.nome, protocolo: 'PRT-2', tipo_solicitacao: 'Alteração', status: 'FEITO' },
    { ...request, id: 3, org_id: 2, org_nome: inactiveOrg.nome, protocolo: 'PRT-3', tipo_solicitacao: null, status: 'CANCELADO' },
  ]);
  const { router } = renderSession({ role: 'admin' }, '/admin/solicitacoes', queryClient);

  expect(await screen.findByRole('heading', { name: 'Fila global de solicitações' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Todos os status' })).toHaveAttribute('aria-pressed', 'true');
  const type = screen.getByRole('combobox', { name: 'Tipo de solicitação' });
  expect(type).toHaveValue('');
  expect(screen.getAllByRole('button', { name: /^Ver detalhes/ })).toHaveLength(3);
  await user.selectOptions(screen.getByRole('combobox', { name: 'Órgão' }), '2');
  await user.selectOptions(type, 'alteracao');
  await user.click(screen.getByRole('button', { name: 'Concluídas' }));
  expect(router.history.location.search).toContain('orgId=2');
  expect(router.history.location.search).toContain('tipo=alteracao');
  const search = screen.getByRole('textbox', { name: 'Buscar solicitação' });
  await user.type(search, 'PRT-1');
  expect(screen.getByText('Nenhuma solicitação encontrada para o filtro atual.')).toBeVisible();
  await user.clear(search);
  await user.type(search, 'PRT-2');
  const details = screen.getByRole('button', { name: 'Ver detalhes de PRT-2' });
  await user.click(details);
  expect(details).toHaveAttribute('aria-expanded', 'true');
  expect(screen.queryByRole('combobox', { name: 'Status de PRT-2' })).not.toBeInTheDocument();
});

it.each([
  ['/admin', 'admin-orgs', 'Nenhum órgão cadastrado ainda.', 'Falha ao carregar os órgãos.'],
  ['/admin/usuarios', 'admin-users', 'Nenhum usuário ainda.', 'Falha ao carregar usuários.'],
  ['/admin/solicitacoes', 'requests', 'Nenhuma solicitação.', 'Falha ao carregar: Erro de teste'],
])('distingue dados vazios de erro em %s', async (path, key, empty, error) => {
  const token = 'token-master';
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  queryClient.setQueryData([key, token], []);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ detail: 'Erro de teste' }, { status: 500 })));
  renderSession({ role: 'admin' }, path, queryClient, token);

  expect(await screen.findByText(empty)).toBeVisible();
  await queryClient.resetQueries({ queryKey: [key, token] });
  expect(await screen.findByRole('alert')).toHaveTextContent(error);
  expect(screen.queryByText(empty)).not.toBeInTheDocument();
});

it('fecha o menu com Escape e pela navegação e mantém o foco previsível', async () => {
  const user = userEvent.setup();
  renderSession({ role: 'preenchedor' }, '/minhas-solicitacoes');

  const menu = await screen.findByRole('button', { name: 'Menu' });
  const nav = within(screen.getByRole('navigation', { name: 'Navegação principal' }));
  expect(menu).toHaveAttribute('aria-expanded', 'false');
  await user.click(menu);
  expect(menu).toHaveAttribute('aria-expanded', 'true');
  nav.getByRole('link', { name: 'Minhas solicitações' }).focus();
  await user.keyboard('{Escape}');
  expect(menu).toHaveAttribute('aria-expanded', 'false');
  expect(menu).toHaveFocus();
  await user.click(menu);
  await user.click(nav.getByRole('link', { name: 'Minhas solicitações' }));
  expect(await screen.findByRole('heading', { name: 'Minhas solicitações' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Menu' })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.getByRole('main')).toHaveFocus();
});

it('marca a seção de órgãos no detalhe e troca o destaque ao abrir solicitações', async () => {
  const user = userEvent.setup();
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['admin-org', 7, null], {
    org: { ...activeOrg, id: 7 }, gestores: [], units: [], professional_types: [],
  });
  queryClient.setQueryData(['admin-units', 7, null], []);
  queryClient.setQueryData(['admin-types', 7, null], []);
  queryClient.setQueryData(['admin-orgs', null], []);
  queryClient.setQueryData(['requests', null], []);
  const { signOut } = renderSession({ role: 'admin', perfil: 'master' }, '/admin/orgaos/7', queryClient);

  const nav = within(await screen.findByRole('navigation', { name: 'Navegação principal' }));
  expect(nav.getByRole('link', { name: 'Órgãos', current: 'location' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Voltar aos órgãos' })).toHaveAttribute('href', '/admin');
  await user.click(nav.getByRole('link', { name: 'Solicitações' }));
  expect(await nav.findByRole('link', { name: 'Solicitações', current: 'page' })).toBeVisible();
  expect(nav.getByRole('link', { name: 'Órgãos', current: false })).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Trocar de conta' }));
  expect(signOut).toHaveBeenCalledOnce();
});

it('oferece os atalhos no início mesmo com um único órgão administrado', async () => {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['admin-units', 2, null], []);
  queryClient.setQueryData(['admin-types', 2, null], []);
  queryClient.setQueryData(['requests', null], []);
  renderSession({
    role: 'gestor',
    perfil: 'admin_orgao',
    orgaos_administrados: [administeredOrg],
  }, '/', queryClient);

  expect(await screen.findByRole('heading', { name: 'Painel de administração', level: 1 })).toBeVisible();
  const main = within(screen.getByRole('main'));
  expect(main.getByRole('link', { name: 'Gerenciar unidades' })).toHaveAttribute('href', '/admin/orgaos/2?secao=unidades');
  expect(main.getByRole('link', { name: 'Abrir fila de solicitações' })).toHaveAttribute('href', '/admin/solicitacoes?orgId=2');
  expect(screen.queryByRole('link', { name: 'Órgão administrado' })).not.toBeInTheDocument();
});

it('abre um painel próprio com catálogos e indicadores do órgão selecionado', async () => {
  const user = userEvent.setup();
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['admin-org', 2, null], {
    org: { ...administeredOrg, ativo: true }, gestores: [], units: [], professional_types: [],
  });
  queryClient.setQueryData(['admin-units', 2, null], [{ ativo: true }, { ativo: false }]);
  queryClient.setQueryData(['admin-types', 2, null], [{ id: 1, nome: 'Educador social', ativo: true }]);
  queryClient.setQueryData(['admin-units', 3, null], [{ ativo: true }, { ativo: true }, { ativo: false }]);
  queryClient.setQueryData(['admin-types', 3, null], []);
  queryClient.setQueryData(['requests', null], [
    request,
    { ...request, id: 2, protocolo: 'PRT-2', org_id: 2 },
    { ...request, id: 3, protocolo: 'PRT-3', org_id: 3, status: 'FEITO', tipo_solicitacao: 'Alteração' },
    { ...request, id: 4, protocolo: 'PRT-4', org_id: 2, status: 'EM_ANDAMENTO' },
  ]);
  const { router } = renderSession({
    role: 'gestor', perfil: 'admin_orgao', orgs: [managedOrg],
    orgaos_administrados: [administeredOrg, otherAdministeredOrg],
  }, '/admin/painel?orgId=1', queryClient);

  const select = await screen.findByRole('combobox', { name: 'Órgão' });
  expect(select).toHaveValue('2');
  expect(within(select).getAllByRole('option').map((option) => option.textContent)).toEqual(['Órgão B', 'Órgão C']);
  const catalog = within(screen.getByRole('region', { name: 'Configuração do órgão' }));
  const overview = within(screen.getByRole('region', { name: 'Operação de acesso' }));
  expect(catalog.getByRole('link', { name: 'Gerenciar unidades' })).toHaveAttribute('href', '/admin/orgaos/2?secao=unidades');
  expect(catalog.getByRole('link', { name: 'Gerenciar tipos de profissional' })).toHaveAttribute('href', '/admin/orgaos/2?secao=profissoes');
  expect(catalog.getByRole('link', { name: 'Configurar formulário' })).toHaveAttribute('href', '/admin/orgaos/2?secao=formulario');
  expect(overview.getAllByRole('definition').map((item) => item.textContent)).toEqual(['1', '1', '0', '2']);
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Buscar solicitação' })).not.toBeInTheDocument();

  await user.selectOptions(select, '3');
  expect(router.history.location.search).toBe('?orgId=3');
  expect(catalog.getByRole('link', { name: 'Configurar formulário' })).toHaveAttribute('href', '/admin/orgaos/3?secao=formulario');
  expect(catalog.getAllByRole('definition').map((item) => item.textContent)).toEqual(['2', '3', '0', '0']);
  expect(overview.getAllByRole('definition').map((item) => item.textContent)).toEqual(['0', '0', '1', '1']);
  expect(overview.getByRole('link', { name: 'Abrir fila de solicitações' })).toHaveAttribute('href', '/admin/solicitacoes?orgId=3');

  await user.selectOptions(select, '2');
  await user.click(catalog.getByRole('link', { name: 'Gerenciar tipos de profissional' }));
  expect(await screen.findByRole('heading', { name: 'Tipos de profissional (profissões)' })).toBeVisible();
  expect(router.history.location.href).toBe('/admin/orgaos/2?secao=profissoes');
  expect(screen.getByRole('button', { name: 'Formulário' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Equipe e órgão' })).not.toBeInTheDocument();
});

it('nega acesso direto ao painel de administração para quem só é gestor', async () => {
  renderSession({ role: 'gestor', perfil: 'gestor', orgs: [managedOrg] }, '/admin/painel');

  expect(await screen.findByRole('heading', { name: 'Acesso não autorizado' })).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Configuração do órgão' })).not.toBeInTheDocument();
});

it('encaminha o índice do gestor e reúne os cartões com as ações permitidas para cada órgão', async () => {
  const user = userEvent.setup();
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['admin-org', 2, null], {
    org: { ...administeredOrg, ativo: true }, gestores: [], units: [], professional_types: [],
  });
  queryClient.setQueryData(['admin-units', 2, null], []);
  queryClient.setQueryData(['admin-types', 2, null], []);
  queryClient.setQueryData(['requests', null], []);
  renderSession({
    role: 'gestor',
    perfil: 'admin_orgao',
    orgs: [managedOrg, { ...administeredOrg, papel: 'gestor' }],
    orgaos_administrados: [administeredOrg, otherAdministeredOrg],
  }, '/gestor', queryClient);

  expect(await screen.findByRole('heading', { name: 'Órgãos administrados', level: 1 })).toBeVisible();
  expect(screen.getAllByRole('heading', { name: 'Órgão B' })).toHaveLength(1);
  expect(screen.getByRole('heading', { name: 'Órgão C' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Órgão A' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Sob gestão' })).not.toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'Administrar órgão' }).map((link) => link.getAttribute('href'))).toEqual([
    '/admin/orgaos/2', '/admin/orgaos/3',
  ]);
  const consult = screen.getAllByRole('link', { name: 'Ver solicitações' })
    .find((link) => link.getAttribute('href') === '/admin/solicitacoes?orgId=1');
  if (!consult) throw new Error('O órgão de consulta deve ter um link para a fila.');
  await user.click(consult);
  expect(await screen.findByRole('heading', { name: 'Solicitações de Órgão A', level: 1 })).toBeVisible();
  await user.click(screen.getByRole('link', { name: 'Início' }));
  expect(await screen.findByRole('heading', { name: 'Painel de administração', level: 1 })).toBeVisible();
  await user.click(screen.getByRole('link', { name: 'Gerenciar unidades' }));
  expect(await screen.findByRole('heading', { name: 'Órgão B', level: 1 })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Voltar ao painel' })).toHaveAttribute('href', '/admin/painel');
});

it.each([
  { administered: [], canSubmitToAnyOrg: false, visibleNames: ['Selecione o órgão', 'Órgão A'] },
  { administered: [administeredOrg], canSubmitToAnyOrg: false, visibleNames: ['Selecione o órgão', 'Órgão A', 'Órgão B'] },
  { administered: [administeredOrg], canSubmitToAnyOrg: true, visibleNames: ['Selecione o órgão', 'Órgão A', 'Órgão B', 'Órgão C'] },
])('respeita o escopo do perfil no seletor da solicitação', async ({ administered, canSubmitToAnyOrg, visibleNames }) => {
  const queryClient = new QueryClient();
  const orgs: Org[] = [
    { id: 1, nome: 'Órgão A', slug: 'org-a', sigla: null, ativo: true },
    { id: 2, nome: 'Órgão B', slug: 'org-b', sigla: null, ativo: true },
    { id: 3, nome: 'Órgão C', slug: 'org-c', sigla: null, ativo: true },
  ];
  queryClient.setQueryData(['orgs', null], orgs);
  renderSession({
    role: 'gestor',
    orgs: [managedOrg],
    orgaos_administrados: administered,
    pode_solicitar_para_qualquer_orgao: canSubmitToAnyOrg,
  }, '/solicitar', queryClient);

  const orgSelect = await screen.findByRole('combobox', { name: /^Órgão/ });
  expect(within(orgSelect).getAllByRole('option').map((option) => option.textContent)).toEqual(visibleNames);
});

it('filtra a fila pelo órgão da URL e mantém consulta e status conforme o vínculo', async () => {
  const user = userEvent.setup();
  const token = 'token-ficticio';
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  const recordToUpdate: RequestRecord = {
    ...request, id: 2, protocolo: 'PRT-2', org_id: 2, org_nome: 'Órgão B',
    nome_completo: 'Profissional Lima', email: 'lima@example.com', unit_nome: 'CRAS Centro',
  };
  let records = [
    request, recordToUpdate,
    { ...request, id: 3, protocolo: 'PRT-3', org_id: 2, org_nome: 'Órgão B', status: 'FEITO' as const },
  ];
  queryClient.setQueryData(['requests', token], records);
  let denyUpdate = true;
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method !== 'PATCH') return Response.json(records);
    if (denyUpdate) return Response.json({ detail: 'acesso negado' }, { status: 403 });
    const updated = { ...recordToUpdate, status: 'EM_ANDAMENTO' as const };
    records = records.map((record) => record.id === updated.id ? updated : record);
    return Response.json(updated);
  });
  vi.stubGlobal('fetch', fetchMock);
  renderSession({
    role: 'gestor',
    perfil: 'admin_orgao',
    orgs: [managedOrg],
    orgaos_administrados: [administeredOrg],
  }, '/gestor/orgaos/1', queryClient, token);

  const details = await screen.findByRole('button', { name: 'Ver detalhes de PRT-1' });
  await user.click(details);
  expect(details).toHaveAttribute('aria-expanded', 'true');
  expect(screen.queryByRole('combobox', { name: 'Status de PRT-1' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Ver detalhes de PRT-2' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /unidades|tipos de profissional/i })).not.toBeInTheDocument();

  await user.click(screen.getByRole('link', { name: 'Voltar aos órgãos' }));
  await user.click((await screen.findAllByRole('link', { name: 'Ver solicitações' }))[0]);
  expect(await screen.findByRole('heading', { name: 'Solicitações de Órgão B' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Solicitações', current: 'page' })).toBeVisible();
  const total = screen.getByRole('button', { name: 'Total de solicitações 2' });
  expect(screen.getByRole('button', { name: 'Pendentes 1' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Ver detalhes de PRT-1' })).not.toBeInTheDocument();

  const search = screen.getByRole('textbox', { name: 'Buscar solicitação' });
  for (const term of ['PRT-2', '  LIMA  ', 'lima@example.com', 'cras centro']) {
    await user.clear(search);
    await user.type(search, term);
    expect(screen.getByRole('button', { name: 'Ver detalhes de PRT-2' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Ver detalhes de PRT-3' })).not.toBeInTheDocument();
  }
  await user.click(screen.getByRole('button', { name: 'Concluídas' }));
  expect(screen.getByText('Nenhuma solicitação encontrada para o filtro atual.')).toBeVisible();
  expect(total).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Limpar busca' }));
  expect(screen.getByRole('button', { name: 'Ver detalhes de PRT-3' })).toBeVisible();
  await user.click(total);
  const edit = screen.getByRole('combobox', { name: 'Status de PRT-2' });
  await user.selectOptions(edit, 'EM_ANDAMENTO');
  expect(await screen.findByRole('alert')).toHaveTextContent('acesso negado');
  expect(edit).toHaveValue('PENDENTE');
  denyUpdate = false;
  await user.selectOptions(edit, 'EM_ANDAMENTO');
  expect(await screen.findByRole('button', { name: 'Pendentes 0' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Em andamento 1' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Concluídas 1' })).toBeVisible();
  expect(edit).toHaveValue('EM_ANDAMENTO');
  expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/requests\/2\/status$/),
    expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ status: 'EM_ANDAMENTO' }) }),
  );

  await user.selectOptions(screen.getByRole('combobox', { name: 'Órgão' }), '');
  expect(await screen.findByRole('button', { name: 'Total de solicitações 3' })).toBeVisible();
  expect(await screen.findByRole('combobox', { name: 'Status de PRT-2' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Ver detalhes de PRT-1' })).toBeVisible();
  expect(screen.queryByRole('combobox', { name: 'Status de PRT-1' })).not.toBeInTheDocument();
});

it('abre o recorte vazio pelo link direto da fila', async () => {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['requests', null], []);
  renderSession({
    role: 'preenchedor',
    perfil: 'admin_orgao',
    orgaos_administrados: [administeredOrg],
  }, '/admin/solicitacoes?orgId=2', queryClient);

  expect(await screen.findByRole('heading', { name: 'Solicitações de Órgão B' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Total de solicitações 0' })).toBeVisible();
  expect(screen.getByText('Nenhuma solicitação deste órgão.')).toBeVisible();
});

it('nega a fila legada ao Gestor local e aponta o Início para o formulário', async () => {
  renderSession({ role: 'gestor', perfil: 'gestor', orgs: [managedOrg] }, '/gestor/solicitacoes');

  expect(await screen.findByRole('heading', { name: 'Acesso não autorizado' })).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Meus órgãos' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/cadastro');
});

it('mostra detalhes de auditoria ao Master e mantém filtros independentes por seção', async () => {
  const user = userEvent.setup();
  const queryClient = createTestQueryClient();
  const event: AuditEventRecord = {
    id: 5, request_id: 1, protocolo: 'PRT-1', org_nome: 'Órgão A', tipo: 'status',
    actor_email: 'autor@prefeitura.rio', origem: 'api', created_at: '2026-12-15T13:00:00Z',
    antes: JSON.stringify({ status: 'PENDENTE', obs: 'Observação inicial' }),
    depois: JSON.stringify({ status: 'FEITO', obs: '' }),
  };
  const exported: ExportAuditRecord = {
    id: 1, actor_email: 'autor@prefeitura.rio', export_format: 'csv', org_id: 1, record_count: 7,
    status_filter: 'FEITO', since_filter: '2026-12-15', until_filter: null, created_at: event.created_at,
  };
  queryClient.setQueryData(['admin-orgs', null], [activeOrg]);
  queryClient.setQueryData(['admin-audit-events', null, 200], [
    event,
    { ...event, id: 4, tipo: 'create', antes: null,
      depois: JSON.stringify({ tipo_solicitacao: 'Cadastro', cpf: 'dado-pessoal-omitido' }) },
  ]);
  queryClient.setQueryData(['admin-export-audit', null, 100], [exported]);
  renderSession({ role: 'admin', perfil: 'master' }, '/admin/auditoria', queryClient);

  const cards = within(await screen.findByRole('list', { name: 'Eventos de auditoria' })).getAllByRole('listitem');
  expect(cards).toHaveLength(2);
  expect(within(cards[0]).getByRole('heading', { name: 'Pendente → Feito' })).toBeVisible();
  await user.click(within(cards[0]).getByText('Detalhes do evento'));
  expect(within(cards[0]).getByText('Observação inicial')).toBeVisible();
  expect(within(cards[0]).getByText('Sem observação')).toBeVisible();
  await user.click(within(cards[1]).getByText('Detalhes do evento'));
  expect(within(cards[1]).getByText('Cadastro')).toBeVisible();
  expect(screen.queryByText('dado-pessoal-omitido')).not.toBeInTheDocument();

  await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo de evento' }), 'criada');
  const search = screen.getByRole('searchbox', { name: 'Buscar na auditoria' });
  await user.type(search, 'Orgão A');
  expect(screen.getByRole('status')).toHaveTextContent('1 de 2 registros carregados');
  await user.click(screen.getByRole('button', { name: 'Exportações (LGPD)' }));
  expect(search).toHaveValue('');
  expect(screen.getByRole('heading', { name: 'Exportação CSV' })).toBeVisible();
  await user.click(screen.getByText('Filtros da exportação'));
  expect(screen.getByText('15/12/2026')).toBeVisible();
  expect(screen.getByText('Feito')).toBeVisible();
  await user.selectOptions(screen.getByRole('combobox', { name: 'Formato' }), 'json');
  expect(screen.getByText('Nenhum registro corresponde aos filtros atuais.')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Limpar filtros' }));
  expect(screen.getByRole('heading', { name: 'Exportação CSV' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Eventos de solicitações' }));
  expect(search).toHaveValue('Orgão A');
  expect(screen.getByRole('combobox', { name: 'Tipo de evento' })).toHaveValue('criada');
});

it('combina órgão e tipo na URL e mantém os indicadores antes da busca e do filtro por status', async () => {
  const user = userEvent.setup();
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['requests', null], [
    request,
    { ...request, id: 2, protocolo: 'PRT-2', org_id: 2, org_nome: 'Órgão B', status: 'FEITO' },
    { ...request, id: 3, protocolo: 'PRT-3', org_id: 2, org_nome: 'Órgão B', tipo_solicitacao: 'Alteração', status: 'JA_EXISTENTE' },
    { ...request, id: 4, protocolo: 'PRT-4', org_id: 4, org_nome: 'Órgão de um protocolo próprio', tipo_solicitacao: null },
  ]);
  const { router } = renderSession({
    role: 'gestor', perfil: 'admin_orgao', orgs: [managedOrg],
    orgaos_administrados: [administeredOrg, otherAdministeredOrg],
  }, '/admin/solicitacoes?tipo=cadastro', queryClient);

  expect(await screen.findByRole('button', { name: 'Total de solicitações 2' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Pendentes 1' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Concluídas 1' })).toBeVisible();
  const org = screen.getByRole('combobox', { name: 'Órgão' });
  expect(within(org).getByRole('option', { name: 'Órgão C' })).toBeInTheDocument();
  expect(within(org).getByRole('option', { name: 'Órgão de um protocolo próprio' })).toBeInTheDocument();
  await user.selectOptions(org, '2');
  expect(await screen.findByRole('heading', { name: 'Solicitações de Órgão B' })).toBeVisible();
  expect(router.history.location.search).toContain('orgId=2');
  expect(router.history.location.search).toContain('tipo=cadastro');
  const total = screen.getByRole('button', { name: 'Total de solicitações 1' });
  expect(screen.getByRole('button', { name: 'Concluídas 1' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Pendentes 0' }));
  expect(screen.getByText('Nenhuma solicitação encontrada para o filtro atual.')).toBeVisible();
  await user.click(total);
  const search = screen.getByRole('textbox', { name: 'Buscar solicitação' });
  await user.type(search, 'sem resultado');
  expect(screen.getByText('Nenhuma solicitação encontrada para o filtro atual.')).toBeVisible();
  expect(total).toBeVisible();
  await user.clear(search);

  await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo de solicitação' }), 'alteracao');
  expect(await screen.findByRole('button', { name: 'Ver detalhes de PRT-3' })).toBeVisible();
  expect(router.history.location.search).toContain('orgId=2');
  expect(router.history.location.search).toContain('tipo=alteracao');
  expect(screen.getByRole('button', { name: 'Concluídas 0' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Já existentes' }));
  expect(screen.getByRole('button', { name: 'Ver detalhes de PRT-3' })).toBeVisible();
});

it('avisa sobre o limite da API mesmo com o recorte por tipo vazio', async () => {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['requests', null], Array.from({ length: 2000 }, (_, id) => ({
    ...request, id, tipo_solicitacao: null,
  })));
  renderSession({ role: 'gestor', perfil: 'admin_orgao' }, '/admin/solicitacoes?tipo=cadastro', queryClient);

  expect(await screen.findByText(/2000 registros carregados mais recentes/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Total de solicitações 0' })).toBeVisible();
  expect(screen.getByText('Nenhuma solicitação deste tipo no recorte atual.')).toBeVisible();
});

it('foca a pergunta obrigatória e confirma o protocolo retornado depois do envio', async () => {
  const user = userEvent.setup();
  const token = 'token-ficticio';
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  queryClient.setQueryData(['orgs', token], [
    { ...managedOrg, ativo: true },
  ]);
  queryClient.setQueryData(['units', 1, token], [{ id: 1, nome: 'Unidade A' }]);
  queryClient.setQueryData(['professional-types', 1, token], [{ id: 1, nome: 'Educador social' }]);
  queryClient.setQueryData(['published-form', 1, token], {
    id: 3, model: 'current', choices: {}, consent: null,
    questions: [{ id: 'q1', label: 'Pergunta de teste', required: true, type: 'text', options: [] }],
  });
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
    Response.json(init?.method === 'POST' ? { protocolo: 'PRT-FICTICIO-1' } : []),
  );
  vi.stubGlobal('fetch', fetchMock);
  renderSession({ role: 'preenchedor' }, '/cadastro', queryClient, token);

  await user.selectOptions(await screen.findByRole('combobox', { name: /^Órgão/ }), '1');
  await user.selectOptions(screen.getByRole('combobox', { name: /^Unidade/ }), '1');
  await user.selectOptions(screen.getByRole('combobox', { name: /^Tipo de profissional/ }), '1');
  await user.selectOptions(screen.getByRole('combobox', { name: /^Tipo de conta/ }), 'Nível médio');
  await user.type(screen.getByRole('textbox', { name: /^Nome completo/ }), 'Pessoa fictícia');
  await user.type(screen.getByRole('textbox', { name: /^E-mail profissional/ }), 'pessoa@example.test');
  expect(screen.getByRole('textbox', { name: 'CPF (opcional)' })).not.toBeRequired();
  await user.click(screen.getByRole('checkbox'));

  const question = screen.getByRole('textbox', { name: /^Pergunta de teste/ });
  await user.click(screen.getByRole('button', { name: 'Enviar solicitação' }));
  expect(await screen.findByText('Preencha esta pergunta.')).toBeVisible();
  expect(question).toHaveAccessibleDescription('Preencha esta pergunta.');
  expect(fetchMock).not.toHaveBeenCalled();

  await user.type(question, 'Resposta fictícia');
  await user.click(screen.getByRole('button', { name: 'Enviar solicitação' }));
  expect(await screen.findByRole('heading', { name: 'Solicitação enviada' })).toBeVisible();
  expect(screen.getByRole('status')).toHaveTextContent('PRT-FICTICIO-1');
  const submission = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')?.[1];
  expect(JSON.parse(String(submission?.body))).toMatchObject({
    form_version_id: 3,
    respostas_extras: { q1: 'Resposta fictícia' },
  });
});

it('normaliza os dados do formulário SMAS e envia apenas datas e identificadores válidos', async () => {
  const user = userEvent.setup();
  const token = 'token-ficticio';
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
  queryClient.setQueryData(['orgs', token], [{ ...managedOrg, ativo: true }]);
  queryClient.setQueryData(['units', 1, token], [{ id: 1, nome: 'Unidade A' }]);
  queryClient.setQueryData(['professional-types', 1, token], [{ id: 1, nome: 'Educador social' }]);
  queryClient.setQueryData(['published-form', 1, token], {
    id: 4, model: 'smas', consent: 'Declaração de teste', questions: [],
    choices: {
      sexo_biologico: ['Feminino'],
      identidade_genero: ['Não desejo informar'],
      responsavel_preenchimento: ['Diretor(a)'],
    },
  });
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
    Response.json(init?.method === 'POST' ? { protocolo: 'PRT-FICTICIO-2' } : []),
  );
  vi.stubGlobal('fetch', fetchMock);
  renderSession({ role: 'preenchedor' }, '/cadastro', queryClient, token);

  await user.selectOptions(await screen.findByRole('combobox', { name: /^Órgão/ }), '1');
  await user.selectOptions(await screen.findByRole('combobox', { name: /^Equipamento de referência/ }), '1');
  await user.selectOptions(screen.getByRole('combobox', { name: /^Tipo de profissional/ }), '1');
  await user.selectOptions(screen.getByRole('combobox', { name: /^Tipo de conta/ }), 'Nível médio');
  await user.type(screen.getByRole('textbox', { name: /^Nome completo/ }), 'Pessoa fictícia');
  await user.type(screen.getByRole('textbox', { name: /^E-mail profissional/ }), 'pessoa@example.test');
  await user.type(screen.getByRole('textbox', { name: /^Cargo/ }), 'Analista');
  await user.selectOptions(screen.getByRole('combobox', { name: /^Sexo biológico/ }), 'Feminino');
  await user.selectOptions(screen.getByRole('combobox', { name: /^Identidade de gênero/ }), 'Não desejo informar');
  await user.selectOptions(screen.getByRole('combobox', { name: /^Responsável pelo preenchimento/ }), 'Diretor(a)');
  await user.type(screen.getByRole('textbox', { name: /^Nome do responsável/ }), 'Responsável fictício');
  await user.click(screen.getByRole('checkbox'));

  const cpf = screen.getByRole('textbox', { name: /^CPF/ });
  const birthDate = screen.getByRole('textbox', { name: /^Data de nascimento/ });
  const phone = screen.getByRole('textbox', { name: /^Telefone/ });
  const submit = screen.getByRole('button', { name: 'Enviar solicitação' });
  expect(cpf).toBeRequired();
  await user.click(submit);
  expect(await screen.findByText('Informe o CPF.')).toBeVisible();

  await user.click(cpf);
  await user.paste('012.345.678-91');
  expect(cpf).toHaveValue('01234567891');
  await user.type(birthDate, '31022000');
  expect(birthDate).toHaveValue('31/02/2000');
  await user.click(phone);
  await user.paste('+55 (21) 98765-4321 0');
  expect(phone).toHaveValue('219876543210');
  await user.click(submit);
  expect(await screen.findByText('CPF inválido.')).toBeVisible();
  expect(screen.getByText(/^Informe uma data válida/)).toBeVisible();
  expect(screen.getByText(/^Telefone inválido/)).toBeVisible();
  expect(fetchMock).not.toHaveBeenCalled();

  await user.clear(cpf);
  await user.paste('012.345.678-90');
  await user.clear(birthDate);
  await user.type(birthDate, '29022000');
  await user.clear(phone);
  await user.paste('+55 (21) 98765-4321');
  expect(phone).toHaveValue('21987654321');
  await user.click(submit);

  expect(await screen.findByRole('heading', { name: 'Solicitação enviada' })).toBeVisible();
  const submission = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')?.[1];
  expect(JSON.parse(String(submission?.body))).toMatchObject({
    cpf: '01234567890', data_nascimento: '2000-02-29', telefone: '21987654321',
  });
});

function renderAnonymous(path = '/', queryClient = createTestQueryClient()) {
  const promptGoogle = vi.fn().mockResolvedValue(undefined);
  vi.mocked(useAuth).mockReturnValue({
    user: null,
    me: null,
    token: null,
    canSignIn: true,
    isGoogleConfigured: true,
    oneTapFallback: false,
    isLoading: false,
    error: null,
    rejectedEmail: null,
    loginWithEmail: vi.fn(),
    clearRejection: vi.fn(),
    exchangeWorkspaceTicket: vi.fn(),
    promptGoogle,
    signOut: vi.fn(),
  });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, promptGoogle };
}

it('oferece apenas o Google para entrar no painel sem sessão', async () => {
  const { promptGoogle } = renderAnonymous('/painel');

  expect(await screen.findByRole('heading', { name: 'Acesso ao painel' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Gestão de Solicitações de Acesso', level: 1 })).toBeVisible();
  expect(screen.getByText('Painel institucional para analisar pedidos de criação e alteração de contas do Prontuário Carioca de Proteção Social.')).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Solicitar acesso' })).not.toBeInTheDocument();
  expect(promptGoogle).toHaveBeenCalledWith(
    expect.any(HTMLElement),
    expect.objectContaining({ panel: true }),
  );
  expect(screen.queryByLabelText('Senha')).not.toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'E-mail' })).not.toBeInTheDocument();
});

it('redireciona /painel para o Painel Master quando autenticado e mantém Início do preenchedor em /cadastro', async () => {
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['admin-orgs', 'token-master'], [activeOrg]);
  queryClient.setQueryData(['requests', 'token-master'], [request]);

  const { router } = renderSession({ role: 'admin', perfil: 'master' }, '/painel', queryClient, 'token-master');
  expect(await screen.findByRole('heading', { name: 'Painel Master', level: 1 })).toBeVisible();
  expect(router.history.location.pathname).toBe('/');

  cleanup();
  renderSession({ role: 'preenchedor', perfil: 'preenchedor' }, '/minhas-solicitacoes');
  const nav = within(await screen.findByRole('navigation', { name: 'Navegação principal' }));
  expect(nav.getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/cadastro');
});

it('oferece o tour no primeiro login pelo Google', async () => {
  const user = userEvent.setup();
  const queryClient = createTestQueryClient();
  const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', fetchMock);
  queryClient.setQueryData(['requests', 'token-admin-orgao'], []);

  renderSession(
    { role: 'gestor', perfil: 'admin_orgao', orgaos_administrados: [administeredOrg], onboarding_completed: false } as Parameters<typeof renderSession>[0],
    '/',
    queryClient,
    'token-admin-orgao',
  );
  const dialog = within(await screen.findByRole('dialog', { name: 'Tour do painel' }));
  await user.click(dialog.getByRole('button', { name: 'Agora não' }));
  expect(screen.queryByRole('dialog', { name: 'Tour do painel' })).not.toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledWith(
    expect.stringMatching(/\/me\/onboarding$/),
    expect.objectContaining({ method: 'POST' }),
  );
  await user.click(screen.getByRole('button', { name: 'Tour' }));
  expect(await screen.findByRole('heading', { name: 'Acompanhar o painel do órgão' })).toBeVisible();
});

it('exibe a nova logo institucional sem ícone auxiliar na tela inicial e na navbar', async () => {
  renderAnonymous('/painel');
  expect(await screen.findByRole('heading', { name: 'Acesso ao painel' })).toBeVisible();
  const heroLogo = screen.getByRole('img', { name: 'Prefeitura do Rio — Assistência Social' });
  expect(heroLogo.querySelector('img[src="/assets/smas-assinatura-branca.png"]')).toBeInTheDocument();
  expect(document.querySelector('img[src="/icons/icon.svg"]')).not.toBeInTheDocument();

  cleanup();
  const queryClient = createTestQueryClient();
  queryClient.setQueryData(['admin-orgs', 'token-master'], [activeOrg]);
  queryClient.setQueryData(['requests', 'token-master'], [request]);
  renderSession({ role: 'admin', perfil: 'master' }, '/', queryClient, 'token-master');
  expect(await screen.findByRole('heading', { name: 'Painel Master', level: 1 })).toBeVisible();
  const navLogo = screen.getByRole('img', { name: 'Prefeitura do Rio — Assistência Social' });
  expect(navLogo.querySelector('img[src="/assets/smas-assinatura-azul.png"]')).toBeInTheDocument();
  expect(navLogo.querySelector('img[src="/assets/smas-assinatura-branca.png"]')).toBeInTheDocument();
  expect(document.querySelector('header img[src="/icons/icon.svg"]')).not.toBeInTheDocument();
});
