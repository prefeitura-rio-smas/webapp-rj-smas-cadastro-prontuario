import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { CatalogSection } from './catalog-section';

it('filtra itens por busca e status sem exigir rolagem longa', async () => {
  const user = userEvent.setup();
  const onToggle = vi.fn().mockResolvedValue(undefined);

  render(
    <CatalogSection
      title="Unidades"
      description="Lista do órgão"
      items={[
        { id: 1, nome: 'CRAS Acari', ativo: true },
        { id: 2, nome: 'CREAS Centro', ativo: true },
        { id: 3, nome: 'Unidade Desativada', ativo: false },
      ]}
      emptyMessage="Nenhuma unidade."
      searchPlaceholder="Buscar unidade…"
      addLabel="Nova unidade"
      addPlaceholder="Ex.: CRAS"
      inputId="unit-test"
      canEdit
      onToggle={onToggle}
    />,
  );

  expect(screen.getByText('2 ativos de 3')).toBeVisible();

  await user.type(screen.getByRole('textbox', { name: 'Buscar unidade…' }), 'acari');
  expect(screen.getByText('CRAS Acari')).toBeVisible();
  expect(screen.queryByText('CREAS Centro')).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Limpar busca' }));
  await user.click(screen.getByRole('button', { name: 'Inativos (1)' }));
  expect(screen.getByText('Unidade Desativada')).toBeVisible();
  expect(screen.queryByText('CRAS Acari')).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Ativar' }));
  expect(onToggle).toHaveBeenCalledWith({ id: 3, nome: 'Unidade Desativada', ativo: false });
});
