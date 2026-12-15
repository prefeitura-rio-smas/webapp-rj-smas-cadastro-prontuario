import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GuidedTourDialog } from '@/features/onboarding/guided-tour';
import type { Me } from '@/types/api';

const navigateMock = vi.fn();
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => navigateMock,
}));

afterEach(() => {
  cleanup();
  navigateMock.mockReset();
});

function renderTour(me: Me, { showInvite = false } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <GuidedTourDialog me={me} token={null} showInvite={showInvite} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

describe('GuidedTourDialog', () => {
  it('permite ao Administrador de órgão testar filtro, exportação, observação e conclusão na demo', async () => {
    const user = userEvent.setup();
    const orgAdmin: Me = {
      email: 'admin.orgao@teste.rio',
      nome: 'Administrador Teste',
      role: 'gestor',
      perfil: 'admin_orgao',
      orgs: [],
      orgaos_administrados: [{ id: 1, nome: 'SMAS', slug: 'smas', papel: 'admin_orgao' }],
      onboarding_completed: false,
    };

    const { onClose } = renderTour(orgAdmin, { showInvite: true });

    expect(screen.getByRole('dialog', { name: 'Tour do painel' })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Ir para etapa' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Iniciar tour' }));
    expect(screen.getByRole('heading', { name: 'Acompanhar o painel do órgão' })).toHaveFocus();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Ir para etapa' }), screen.getByRole('option', { name: /Filtrar e exportar solicitações/ }));
    expect(screen.getByText('Etapa 4 de 5')).toBeVisible();
    await user.type(screen.getByRole('textbox', { name: 'Buscar na demo da fila' }), 'Maria');
    expect(screen.getByText('Maria Souza')).toBeVisible();
    expect(screen.queryByText('João Lima')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Simular CSV/i }));
    expect(screen.getByRole('status')).toHaveTextContent('CSV simulado com 1 registro(s)');

    await user.click(screen.getByRole('button', { name: 'Próxima etapa' }));
    await user.type(screen.getByRole('textbox', { name: 'Observação interna de demonstração' }), 'Conferido com CRAS');
    await user.click(screen.getByRole('button', { name: 'Salvar observação' }));
    expect(screen.getByText(/Conferido com CRAS/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: /Marcar como Feita/i }));
    expect(screen.getByRole('status')).toHaveTextContent('Conclusão simulada');

    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('heading', { name: 'Filtrar e exportar solicitações' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Sair do tour e abrir Solicitações' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(navigateMock).toHaveBeenCalledWith({ to: '/admin/solicitacoes' });
  });

  it('permite ao Administrador de órgão testar o catálogo e oferece apenas as etapas do perfil', async () => {
    const user = userEvent.setup();
    const adminOrgao: Me = {
      email: 'admin.orgao@teste.rio',
      nome: 'Admin Órgão',
      role: 'preenchedor',
      perfil: 'admin_orgao',
      orgs: [],
      orgaos_administrados: [{ id: 1, nome: 'SMAS', slug: 'smas', papel: 'admin_orgao' }],
      onboarding_completed: true,
    };

    renderTour(adminOrgao);

    const selector = screen.getByRole('combobox', { name: 'Ir para etapa' });
    expect(screen.getByRole('option', { name: /Publicar um formulário/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Criar uma conta de acesso/ })).not.toBeInTheDocument();
    await user.selectOptions(selector, screen.getByRole('option', { name: /Gerenciar unidades e profissões/ }));
    expect(selector).toHaveFocus();
    await user.type(screen.getByRole('textbox', { name: 'Nome da unidade de demonstração' }), 'CRAS Pavuna');
    await user.click(screen.getByRole('button', { name: /Adicionar/i }));
    expect(screen.getByText('CRAS Pavuna')).toBeVisible();

    expect(screen.getByRole('button', { name: 'Sair do tour e abrir Início' })).toBeVisible();
  });

  it('permite ao Master simular a configuração do formulário, a criação de usuário e a anonimização', async () => {
    const user = userEvent.setup();
    const master: Me = {
      email: 'master@teste.rio',
      nome: 'Master',
      role: 'admin',
      perfil: 'master',
      orgs: [],
      onboarding_completed: true,
    };

    const { onClose } = renderTour(master);

    const selector = screen.getByRole('combobox', { name: 'Ir para etapa' });
    await user.selectOptions(selector, screen.getByRole('option', { name: /Publicar um formulário/ }));
    await user.click(screen.getByRole('checkbox', { name: /Turno de trabalho/i }));
    expect(screen.getByText('Turno de trabalho (Manhã / Tarde / Plantão)')).toBeVisible();

    await user.selectOptions(selector, screen.getByRole('option', { name: /Criar uma conta de acesso/ }));
    await user.click(screen.getByRole('button', { name: /Simular criação de Administrador de órgão/i }));
    expect(screen.getByRole('status')).toHaveTextContent('O Master autoriza a conta Google institucional');

    await user.selectOptions(selector, screen.getByRole('option', { name: /Consultar a auditoria/ }));
    expect(screen.getByText('Carlos Eduardo Silva')).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Simular anonimização/i }));
    expect(screen.getByText('[Anonimizado LGPD]')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Concluir tour' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('mostra ao solicitante como enviar um pedido e abre o acompanhamento', async () => {
    const user = userEvent.setup();
    const { onClose } = renderTour({
      email: 'solicitante@teste.rio',
      nome: 'Solicitante',
      role: 'preenchedor',
      perfil: 'preenchedor',
      orgs: [],
    });

    expect(screen.getByRole('heading', { name: 'Enviar e acompanhar solicitações' })).toBeVisible();
    expect(screen.queryByRole('combobox', { name: 'Ir para etapa' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pratique com dados fictícios' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sair do tour e abrir Minhas solicitações' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(navigateMock).toHaveBeenCalledWith({ to: '/minhas-solicitacoes' });
  });
});
