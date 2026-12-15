import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';

import type { RequestRecord } from '@/types/api';
import { RequestsTable } from './requests-table';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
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
  ]} canChangeStatus={() => true} onStatusChange={onStatusChange} />);

  expect(screen.queryByText('00123456789')).not.toBeInTheDocument();
  const first = screen.getByRole('button', { name: 'Ver detalhes de PRT-1' });
  await user.tab();
  await user.tab();
  expect(first).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(first).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByText('00123456789')).toBeVisible();
  expect(screen.getByText('001')).toBeVisible();

  await user.selectOptions(screen.getByRole('combobox', { name: 'Status de PRT-1' }), 'EM_ANDAMENTO');
  expect(onStatusChange).toHaveBeenCalledWith(1, 'EM_ANDAMENTO');
  await user.click(screen.getByRole('button', { name: 'Ver detalhes de PRT-2' }));
  expect(first).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('00123456789')).not.toBeInTheDocument();
  expect(screen.getByText('Não informado')).toBeVisible();
  expect(screen.queryByText('Matrícula')).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Fechar detalhes de PRT-2' }));
  expect(screen.queryByRole('heading', { name: 'Detalhes da solicitação' })).not.toBeInTheDocument();
});

it('permite observações em várias linhas e confirma o salvamento após a resposta', async () => {
  const user = userEvent.setup();
  const onStatusChange = vi.fn();
  const completed = { ...request, status: 'FEITO' as const, obs: 'Conta criada' };
  const props = { requests: [completed], canChangeStatus: () => true, onStatusChange };
  const { rerender } = render(<RequestsTable {...props} />);

  await user.click(screen.getByRole('button', { name: 'Ver detalhes de PRT-1' }));
  const observation = screen.getByRole('textbox', { name: 'Nota de atendimento ou conclusão' });
  expect(observation).toHaveValue('Conta criada');
  await user.type(observation, '{End}{Enter}Conta validada');
  const save = screen.getByRole('button', { name: 'Salvar observação' });
  await user.click(save);
  expect(onStatusChange).toHaveBeenCalledWith(1, 'FEITO', 'Conta criada\nConta validada', expect.any(Function));
  expect(screen.queryByText('Observação salva.')).not.toBeInTheDocument();

  rerender(<RequestsTable {...props} updatingId={1} />);
  expect(save).toBeDisabled();
  rerender(<RequestsTable {...props} failedObservationId={1} statusError={new Error('Falha na requisição')} />);
  expect(save.closest('section')).toContainElement(screen.getByRole('alert'));
  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível salvar a observação.');
  expect(observation).toHaveValue('Conta criada\nConta validada');
  await user.click(save);
  rerender(<RequestsTable {...props} />);
  act(() => onStatusChange.mock.lastCall?.[3]());
  expect(screen.getByText('Observação salva.')).toBeVisible();
});

it('permite concluir na gestão e confirma cancelamento pelo solicitante', async () => {
  const user = userEvent.setup();
  const onStatusChange = vi.fn();
  const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  vi.stubGlobal('confirm', confirm);
  const available = { ...request, pode_concluir: true, pode_cancelar: true };
  const { rerender } = render(<RequestsTable requests={[available]} onStatusChange={onStatusChange} />);
  await user.click(screen.getByRole('button', { name: 'Marcar PRT-1 como feita' }));
  expect(onStatusChange).toHaveBeenCalledWith(1, 'FEITO');
  onStatusChange.mockClear();

  rerender(<RequestsTable requests={[available]} onStatusChange={onStatusChange} tracking />);
  expect(screen.queryByRole('button', { name: /como feita/ })).not.toBeInTheDocument();
  const cancel = screen.getByRole('button', { name: 'Cancelar solicitação PRT-1' });
  await user.click(cancel);
  expect(onStatusChange).not.toHaveBeenCalled();
  await user.click(cancel);
  expect(confirm).toHaveBeenCalledWith('Cancelar a solicitação PRT-1?');
  expect(onStatusChange).toHaveBeenCalledWith(1, 'CANCELADO');

  rerender(<RequestsTable requests={[{ ...available, status: 'CANCELADO' }]} onStatusChange={onStatusChange} tracking />);
  expect(screen.getByText('Cancelado')).toBeVisible();
  expect(screen.getByText(request.nome_completo)).toHaveClass('line-through');
  expect(screen.queryByRole('button', { name: 'Cancelar solicitação PRT-1' })).not.toBeInTheDocument();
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

it('restringe a cópia à identificação e exibe os responsáveis em uma seção própria', async () => {
  const user = userEvent.setup();
  const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
  render(<RequestsTable requests={[{
    ...request, cpf: '012.345.678-90', data_nascimento: '2000-02-29', telefone: '+55 (21) 2976-1234',
    nome_social: 'Não informado', email_enviado: 'E-mail de acompanhamento', cargo: 'Analista',
    responsavel_preenchimento: 'Diretor(a)', nome_responsavel_preenchimento: 'Responsável fictício',
    declaracao_consentimento: true,
    respostas_extras: [
      { label: 'Turnos', value: ['Manhã', 'Tarde'] },
      { label: 'Quantidade', value: 0 },
      { label: 'Observação', value: 'Linha 1\nLinha 2' },
      { label: 'Campo sem resposta', value: [] },
    ],
  }]} />);

  await user.click(screen.getByRole('button', { name: 'Ver detalhes de PRT-1' }));
  expect(screen.getByText('29/02/2000')).toBeVisible();
  expect(screen.getByText('2129761234')).toBeVisible();
  const identification = within(screen.getByRole('heading', { name: 'Identificação e contato' }).closest('section')!);
  const responsible = within(screen.getByRole('heading', { name: 'Responsáveis' }).closest('section')!);
  expect(responsible.getByText('Diretor(a)')).toBeVisible();
  expect(responsible.getByText('Responsável fictício')).toBeVisible();
  expect(identification.queryByText('Responsável fictício')).not.toBeInTheDocument();
  expect(screen.getByText('Manhã, Tarde')).toBeVisible();
  expect(screen.getByText('Aceita')).toBeVisible();
  expect(screen.getAllByRole('button', { name: /^Copiar/ })).toEqual(identification.getAllByRole('button', { name: /^Copiar/ }));
  expect(identification.queryByRole('button', { name: 'Copiar Nome social' })).not.toBeInTheDocument();

  for (const [label, value] of [['CPF', '01234567890'], ['Data de nascimento', '29/02/2000']]) {
    await user.click(screen.getByRole('button', { name: `Copiar ${label}` }));
    expect(write).toHaveBeenLastCalledWith(value);
  }
  await user.click(identification.getByRole('button', { name: 'Copiar identificação' }));
  expect(write).toHaveBeenLastCalledWith([
    'Nome completo: Profissional Teste',
    'CPF: 01234567890', 'E-mail profissional: teste@example.com', 'Telefone: 2129761234',
    'Data de nascimento: 29/02/2000',
  ].join('\n'));
  expect(screen.getByRole('status')).toHaveTextContent('Dados de identificação copiados');
});

it('seleciona o texto para cópia manual quando a área de transferência falha', async () => {
  const user = userEvent.setup();
  vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('Bloqueado'));
  render(<RequestsTable requests={[{ ...request, data_nascimento: '29/02/2000' }]} />);

  await user.click(screen.getByRole('button', { name: 'Ver detalhes de PRT-1' }));
  await user.click(screen.getByRole('button', { name: 'Copiar Data de nascimento' }));
  const text = await screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Texto para copiar' });
  expect(text).toHaveValue('29/02/2000');
  expect(text).toHaveFocus();
  expect([text.selectionStart, text.selectionEnd]).toEqual([0, text.value.length]);
  expect(screen.getByRole('status')).toHaveTextContent('Copie o texto selecionado.');

  await user.click(screen.getByRole('button', { name: 'Copiar identificação' }));
  expect(text.value).toContain('Data de nascimento: 29/02/2000');
  expect(text.value).not.toContain('Matrícula');
});

it('mantém o acompanhamento sem expor as respostas nem ações de cópia', async () => {
  const user = userEvent.setup();
  render(<RequestsTable requests={[{ ...request, email_enviado: 'Enviado', obs: 'Nota interna' }]} tracking />);
  await user.click(screen.getByRole('button', { name: 'Ver detalhes de PRT-1' }));
  expect(screen.getByText('Enviado')).toBeVisible();
  expect(screen.queryByText('CPF')).not.toBeInTheDocument();
  expect(screen.queryByText('Nota interna')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Copiar/ })).not.toBeInTheDocument();
});
