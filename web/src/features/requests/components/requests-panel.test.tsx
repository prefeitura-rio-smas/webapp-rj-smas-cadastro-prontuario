import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { RequestsPanel } from './requests-panel';

afterEach(cleanup);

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
