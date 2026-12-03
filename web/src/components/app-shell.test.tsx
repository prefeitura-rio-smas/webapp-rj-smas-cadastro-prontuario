import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import { routeTree } from '@/app/routeTree.gen';
import { useAuth } from '@/features/auth/auth-provider';
import type { Me } from '@/types/api';

vi.mock('@/features/auth/auth-provider', () => ({ useAuth: vi.fn() }));
vi.mock('@tanstack/react-router-devtools', () => ({ TanStackRouterDevtools: () => null }));

afterEach(cleanup);

function renderSession(profile: Pick<Me, 'role' | 'perfil'>, path = '/') {
  const email = 'teste@prefeitura.rio';
  const signOut = vi.fn().mockResolvedValue(undefined);
  vi.mocked(useAuth).mockReturnValue({
    user: { email } as NonNullable<ReturnType<typeof useAuth>['user']>,
    me: { email, nome: null, orgs: [], ...profile },
    token: null,
    isLoading: false,
    redirecting: false,
    error: null,
    signIn: vi.fn(),
    signOut,
  });

  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return signOut;
}

it.each<{ profile: Pick<Me, 'role' | 'perfil'>; links: string[]; landing: string }>([
  {
    profile: { role: 'admin', perfil: 'master' },
    links: ['Órgãos', 'Usuários', 'Solicitações'],
    landing: 'Órgãos',
  },
  {
    profile: { role: 'preenchedor', perfil: 'admin_orgao' },
    links: ['Órgãos administrados', 'Solicitações'],
    landing: 'Órgãos administrados',
  },
  {
    profile: { role: 'gestor' },
    links: ['Meus órgãos', 'Solicitações'],
    landing: 'Meus órgãos',
  },
  {
    profile: { role: 'gestor', perfil: 'admin_orgao' },
    links: ['Órgãos administrados', 'Órgãos sob gestão', 'Solicitações'],
    landing: 'Órgãos administrados',
  },
  {
    profile: { role: 'preenchedor' },
    links: ['Minhas solicitações'],
    landing: 'Nova solicitação',
  },
])('exibe as opções de navegação e a página inicial de $profile', async ({ profile, links, landing }) => {
  renderSession(profile);

  const nav = await screen.findByRole('navigation', { name: 'Navegação principal' });
  expect(screen.getAllByRole('navigation')).toHaveLength(1);
  expect(within(nav).getAllByRole('link').map((link) => link.textContent)).toEqual([
    ...links,
    'Nova solicitação',
  ]);
  expect(within(nav).getByRole('link', { name: landing, current: 'page' })).toBeVisible();
});

it('marca a seção de órgãos no detalhe e troca o destaque ao abrir solicitações', async () => {
  const user = userEvent.setup();
  const signOut = renderSession({ role: 'admin', perfil: 'master' }, '/admin/orgaos/7');

  const nav = within(await screen.findByRole('navigation', { name: 'Navegação principal' }));
  expect(nav.getByRole('link', { name: 'Órgãos', current: 'location' })).toBeVisible();
  await user.click(nav.getByRole('link', { name: 'Solicitações' }));
  expect(await nav.findByRole('link', { name: 'Solicitações', current: 'page' })).toBeVisible();
  expect(nav.getByRole('link', { name: 'Órgãos', current: false })).toBeVisible();

  await user.click(screen.getByRole('button', { name: 'Trocar de conta' }));
  expect(signOut).toHaveBeenCalledOnce();
});
