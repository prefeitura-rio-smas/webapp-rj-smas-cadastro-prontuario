import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { routeTree } from '@/app/routeTree.gen';
import { AuthProvider } from './auth-provider';

vi.mock('@tanstack/react-router-devtools', () => ({ TanStackRouterDevtools: () => null }));
vi.mock('./one-tap', async (importOriginal) => ({
  ...await importOriginal<typeof import('./one-tap')>(),
  isOneTapConfigured: false,
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('pede novo login quando a API rejeita a sessão do Master ao abrir um órgão', async () => {
  const token = 'token-master';
  localStorage.setItem('cadastro.session', JSON.stringify({
    token, email: 'master@prefeitura.rio', expiresAt: Date.now() + 60_000,
  }));
  const fetchMock = vi.fn(async (url: string) => {
    if (url.endsWith('/me')) {
      return Response.json({ email: 'master@prefeitura.rio', role: 'admin', perfil: 'master', orgs: [] });
    }
    if (url.endsWith('/admin/orgs/1')) {
      return Response.json({
        org: { id: 1, nome: 'Órgão Teste', slug: 'orgao-teste', ativo: true },
        gestores: [], units: [], professional_types: [],
      });
    }
    if (url.endsWith('/admin/orgs/2')) {
      return Response.json({ detail: 'sessao invalida ou expirada' }, { status: 401 });
    }
    return Response.json([]);
  });
  vi.stubGlobal('fetch', fetchMock);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: ['/admin/orgaos/1'] }) });

  render(
    <QueryClientProvider client={client}>
      <AuthProvider><RouterProvider router={router} /></AuthProvider>
    </QueryClientProvider>,
  );

  expect(await screen.findByRole('heading', { name: 'Órgão Teste' })).toBeVisible();
  await act(() => router.navigate({ to: '/admin/orgaos/$orgId', params: { orgId: '2' } }));
  expect(await screen.findByText('Sua sessão foi encerrada. Entre novamente.')).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Acesso ao painel' })).toBeVisible();
  expect(localStorage.getItem('cadastro.session')).toBeNull();
  expect(client.getQueryData(['admin-org', 1, token])).toBeUndefined();
  expect(fetchMock).toHaveBeenCalledWith(
    expect.stringMatching(/\/admin\/orgs\/2$/),
    expect.objectContaining({ headers: expect.objectContaining({ Authorization: 'Bearer token-master' }) }),
  );
});
