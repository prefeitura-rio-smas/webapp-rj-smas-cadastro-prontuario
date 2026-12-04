import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import type { RequestRecord } from '@/types/api';
import { RequestsTable } from './requests-table';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const request: RequestRecord = {
  id: 1, protocolo: 'PRT-1', org_id: 1, org_nome: 'Órgão Teste',
  unit_id: 1, unit_nome: 'Unidade A', professional_type_id: 1,
  professional_type_nome: 'Educador Social', tipo_solicitacao: 'Cadastro',
  nome_completo: 'Profissional Teste', nome_social: null, email: 'teste@example.com',
  cpf: '00123456789', matricula: '001', status: 'PENDENTE', email_enviado: null,
  feito_por: null, created_by_email: 'teste@example.com', created_at: '', updated_at: '',
};

it('abre por teclado, mostra os dados do registro e mantém a ação de status', async () => {
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  vi.spyOn(media, 'matches', 'get').mockReturnValue(true);
  vi.spyOn(window, 'matchMedia').mockReturnValue(media);
  const user = userEvent.setup();
  const onStatusChange = vi.fn();
  render(<RequestsTable requests={[
    request, { ...request, id: 2, protocolo: 'PRT-2', cpf: null, matricula: null },
  ]} onStatusChange={onStatusChange} />);

  expect(screen.queryByText('00123456789')).not.toBeInTheDocument();
  const first = screen.getByRole('button', { name: 'Ver detalhes de PRT-1' });
  await user.tab();
  await user.tab();
  expect(first).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(first).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('00123456789')).toBeVisible();
  expect(screen.getByText('001')).toBeVisible();

  await user.selectOptions(screen.getByRole('combobox', { name: 'Status de PRT-1' }), 'FEITO');
  expect(onStatusChange).toHaveBeenCalledWith(1, 'FEITO');
  await user.click(screen.getByRole('button', { name: 'Ver detalhes de PRT-2' }));
  expect(first).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('00123456789')).not.toBeInTheDocument();
  expect(screen.getByText('Não informado')).toBeVisible();
  expect(screen.queryByText('Matrícula')).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Fechar detalhes de PRT-2' }));
  expect(screen.queryByText('Dados para criar a conta')).not.toBeInTheDocument();
});

it('oculta o painel durante o fechamento e cancela o descarte se ele for reaberto', async () => {
  const user = userEvent.setup();
  render(<RequestsTable requests={[request]} />);

  const button = screen.getByRole('button', { name: 'Ver detalhes de PRT-1' });
  await user.click(button);
  const panel = document.getElementById(button.getAttribute('aria-controls') ?? '');
  expect(panel).not.toBeNull();

  await user.click(button);
  expect(button).toHaveFocus();
  expect(panel).toHaveAttribute('aria-hidden', 'true');
  expect(panel).toHaveAttribute('inert');
  await user.click(button);
  expect(panel).not.toHaveAttribute('aria-hidden');
  expect(panel).not.toHaveAttribute('inert');

  await user.click(button);
  await waitFor(() => expect(panel).not.toBeInTheDocument());
});
