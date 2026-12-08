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

function renderTour(me: Me, { startDirectly = false } = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <GuidedTourDialog me={me} token={null} open startDirectly={startDirectly} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

describe('GuidedTourDialog (modo demo interativo)', () => {
  it('permite ao Gestor testar filtro, exportação, observação e conclusão na demo', async () => {
    const user = userEvent.setup();
    const gestor: Me = {
      email: 'gestor@teste.rio',
      nome: 'Gestor Teste',
      role: 'gestor',
      perfil: 'gestor',
      orgs: [{ id: 1, nome: 'SMAS', slug: 'smas', papel: 'gestor' }],
      onboarding_completed: false,
    };

    renderTour(gestor);

    expect(screen.getByRole('heading', { name: 'Tour interativo do painel' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Iniciar demo interativa/i }));

    // Cena 2: Filtrar e exportar
    await user.click(screen.getByRole('tab', { name: /2\. Filtrar e exportar/i }));
    await user.type(screen.getByRole('textbox', { name: 'Buscar na demo da fila' }), 'Maria');
    expect(screen.getByText('Maria Souza')).toBeVisible();
    expect(screen.queryByText('João Lima')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Simular CSV/i }));
    expect(screen.getByRole('status')).toHaveTextContent('CSV simulado com 1 registro(s)');

    // Cena 3: Atender pedido (observação + concluir)
    await user.click(screen.getByRole('tab', { name: /3\. Atender pedido/i }));
    await user.type(screen.getByRole('textbox', { name: 'Observação interna de demonstração' }), 'Conferido com CRAS');
    await user.click(screen.getByRole('button', { name: 'Salvar obs' }));
    expect(screen.getByText(/Conferido com CRAS/)).toBeVisible();

    await user.click(screen.getByRole('button', { name: /Marcar como Feita/i }));
    expect(screen.getByRole('status')).toHaveTextContent('E-mail automático de conclusão disparado');
  });

  it('permite ao Administrador de órgão testar catálogo de unidades e editor de formulário', async () => {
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

    renderTour(adminOrgao, { startDirectly: true });

    // Cena 2: Unidades
    await user.click(screen.getByRole('tab', { name: /2\. Unidades/i }));
    await user.type(screen.getByRole('textbox', { name: 'Nome da unidade de demonstração' }), 'CRAS Pavuna');
    await user.click(screen.getByRole('button', { name: /Adicionar/i }));
    expect(screen.getByText('CRAS Pavuna')).toBeVisible();

    // Cena 3: Formulário
    await user.click(screen.getByRole('tab', { name: /3\. Formulário/i }));
    await user.click(screen.getByRole('checkbox', { name: /Turno de trabalho/i }));
    expect(screen.getByText(/Turno de trabalho .* pergunta extra ativa/i)).toBeVisible();
  });

  it('permite ao Master simular criação de usuário e anonimização LGPD', async () => {
    const user = userEvent.setup();
    const master: Me = {
      email: 'master@teste.rio',
      nome: 'Master',
      role: 'admin',
      perfil: 'master',
      orgs: [],
      onboarding_completed: true,
    };

    renderTour(master, { startDirectly: true });

    await user.click(screen.getByRole('tab', { name: /3\. Usuários/i }));
    await user.click(screen.getByRole('button', { name: /Simular criação de Gestor local/i }));
    expect(screen.getByRole('status')).toHaveTextContent('6 primeiros dígitos do CPF');

    await user.click(screen.getByRole('tab', { name: /5\. Auditoria/i }));
    expect(screen.getByText('Carlos Eduardo Silva')).toBeVisible();
    await user.click(screen.getByRole('button', { name: /Simular anonimização/i }));
    expect(screen.getByText('[Anonimizado LGPD]')).toBeVisible();
  });
});
