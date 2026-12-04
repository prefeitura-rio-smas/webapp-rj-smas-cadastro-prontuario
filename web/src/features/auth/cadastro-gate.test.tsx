import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { CadastroGate } from '@/features/auth/cadastro-gate';
import { useAuth } from '@/features/auth/auth-provider';

vi.mock('@/features/auth/auth-provider', () => ({ useAuth: vi.fn() }));
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children, to, className }: { children: ReactNode; to: string; className?: string }) => (
    <a href={to} className={className}>{children}</a>
  ),
}));

const promptGoogle = vi.fn();
const exchangeWorkspaceTicket = vi.fn();
const loginWithEmail = vi.fn();

function mockAuth(overrides: Partial<ReturnType<typeof useAuth>>) {
  vi.mocked(useAuth).mockReturnValue({
    user: null,
    me: null,
    token: null,
    isLoading: false,
    error: null,
    canSignIn: true,
    isGoogleConfigured: true,
    oneTapFallback: false,
    rejectedEmail: null,
    loginWithEmail,
    exchangeWorkspaceTicket,
    clearRejection: vi.fn(),
    promptGoogle,
    signOut: vi.fn(),
    ...overrides,
  } as ReturnType<typeof useAuth>);
}

beforeEach(() => {
  promptGoogle.mockReset();
  exchangeWorkspaceTicket.mockReset();
  loginWithEmail.mockReset();
});
afterEach(cleanup);

it('abre o formulário imediatamente e dispara reconhecimento automático em segundo plano', () => {
  mockAuth({ isGoogleConfigured: true });
  render(<CadastroGate><p>formulário</p></CadastroGate>);
  expect(screen.getByText('formulário')).toBeInTheDocument();
  expect(promptGoogle).toHaveBeenCalledTimes(1);
  expect(screen.queryByLabelText('Seu e-mail institucional')).not.toBeInTheDocument();
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
});

it('mostra o popup bloqueante sobre o formulário quando a conta não é @prefeitura.rio', () => {
  mockAuth({ isGoogleConfigured: true, rejectedEmail: 'joao@gmail.com' });
  render(<CadastroGate><p>formulário</p></CadastroGate>);
  expect(promptGoogle).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('alertdialog')).toHaveTextContent('joao@gmail.com');
  expect(screen.getByRole('alertdialog')).toHaveTextContent('@prefeitura.rio');
  expect(screen.queryByRole('button', { name: 'Tentar com outro e-mail' })).not.toBeInTheDocument();
});

it('mostra a barra estilo Google Forms quando a conta @prefeitura.rio é reconhecida', () => {
  mockAuth({
    user: { email: 'servidora@prefeitura.rio' },
    me: { email: 'servidora@prefeitura.rio', nome: null, orgs: [], role: 'preenchedor' },
  });
  render(<CadastroGate><p>formulário</p></CadastroGate>);
  expect(screen.getByText('formulário')).toBeInTheDocument();
  expect(screen.getByText('servidora@prefeitura.rio')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Alternar conta' })).toBeInTheDocument();
  expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
});

it('exibe fallback por e-mail quando Google Client ID não está configurado', () => {
  mockAuth({ isGoogleConfigured: false });
  render(<CadastroGate><p>formulário</p></CadastroGate>);
  expect(screen.getByText('formulário')).toBeInTheDocument();
  expect(promptGoogle).not.toHaveBeenCalled();
  expect(screen.getByLabelText('Seu e-mail institucional')).toBeInTheDocument();
});
