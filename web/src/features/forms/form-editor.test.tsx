import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { apiFetch } from '@/lib/api-client';
import { FormEditor } from './form-editor';

vi.mock('@/lib/api-client', () => ({
  apiFetch: vi.fn(),
}));

function renderEditor() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <FormEditor orgId={1} token="tok" master={false} />
    </QueryClientProvider>,
  );
}

it('atualiza o título da pergunta extra de acordo com o enunciado e usa fallback quando vazio', async () => {
  const user = userEvent.setup();
  vi.mocked(apiFetch).mockResolvedValueOnce({
    questions: [
      {
        id: 'q1',
        label: 'Turno de trabalho',
        description: '',
        type: 'text',
        required: false,
        options: [],
      },
    ],
    hidden_fields: [],
    published: {
      id: 1,
      model: 'current',
      questions: [],
      hidden_fields: [],
      choices: {},
      consent: null,
    },
  });

  renderEditor();

  const existingGroup = await screen.findByRole('group', { name: 'Turno de trabalho' });
  expect(existingGroup).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Salvar rascunho' })).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Adicionar pergunta' }));
  const newGroup = screen.getByRole('group', { name: 'Pergunta extra 2' });
  const newInput = within(newGroup).getByRole('textbox', { name: 'Enunciado' });

  await user.type(newInput, '  Unidade secundária  ');
  expect(screen.getByRole('group', { name: 'Unidade secundária' })).toBeVisible();
  expect(screen.queryByRole('group', { name: 'Pergunta extra 2' })).not.toBeInTheDocument();

  await user.clear(newInput);
  expect(screen.getByRole('group', { name: 'Pergunta extra 2' })).toBeVisible();
});
