import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { subscribeToUnauthorized } from '@/lib/api-client';
import { RequestsPanel } from './requests-panel';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('só libera a exportação depois que a fila carrega com sucesso', () => {
  const props = { title: 'Solicitações', listTitle: 'Fila', token: 'test-token' };
  const { rerender } = render(<RequestsPanel {...props} loading error={null} />);
  const csv = screen.getByRole('button', { name: 'Exportar CSV' });
  const json = screen.getByRole('button', { name: 'Exportar JSON' });

  expect(csv).toBeDisabled();
  expect(json).toBeDisabled();

  rerender(<RequestsPanel {...props} loading={false} error={new Error('Fila indisponível')} />);
  expect(csv).toBeDisabled();
  expect(json).toBeDisabled();

  rerender(<RequestsPanel {...props} loading={false} error={null} requests={[]} />);
  expect(csv).toBeEnabled();
  expect(json).toBeEnabled();
});

it('notifica sessão expirada quando a exportação retorna HTTP 401 e envia request_ids null no limite carregado', async () => {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    async () => Response.json({ detail: 'sessao invalida ou expirada' }, { status: 401 }),
  );
  vi.stubGlobal('fetch', fetchMock);
  const unauthorized = vi.fn();
  const unsubscribe = subscribeToUnauthorized(unauthorized);

  try {
    render(
      <RequestsPanel
        title="Solicitações"
        listTitle="Fila"
        token="expired-token"
        loading={false}
        error={null}
        requests={[]}
        loadedLimit={2000}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));

    await waitFor(() => expect(unauthorized).toHaveBeenCalledWith('expired-token'));
    const body = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body));
    expect(body.request_ids).toBeNull();
  } finally {
    unsubscribe();
  }
});
