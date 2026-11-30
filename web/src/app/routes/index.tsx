import { createFileRoute, Link } from '@tanstack/react-router';

import { FullPageLoader } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-provider';

export const Route = createFileRoute('/')({
  component: HomePage,
});

function HomePage() {
  const { user, me, isLoading } = useAuth();

  if (isLoading) return <FullPageLoader />;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4">
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-semibold uppercase tracking-wide text-sky-700">
              Prefeitura do Rio
            </span>
            <span className="text-lg font-bold text-slate-900">Cadastro Prontuário Social</span>
          </div>
          {user ? (
            <Link
              to="/solicitar"
              className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800"
            >
              Nova solicitação
            </Link>
          ) : (
            <Link
              to="/login"
              className="rounded-lg bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800"
            >
              Entrar
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center gap-8 px-4 py-16">
        <div className="max-w-2xl">
          <p className="text-sm font-semibold uppercase tracking-wide text-sky-700">
            Prontuário Carioca de Proteção Social
          </p>
          <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-900">
            Solicitações de acesso por órgão, sem planilha solta.
          </h1>
          <p className="mt-4 text-base text-slate-600">
            Cada órgão tem seu gestor, suas unidades e seus tipos de profissional. A solicitação entra
            pelo formulário, cai na base oficial e é espelhada na planilha do órgão para o gestor
            processar e enviar o e-mail.
          </p>
        </div>

        {user ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-slate-600">
              Olá, {me?.nome ?? user.displayName ?? user.email}
            </span>
            <Link to="/solicitar" className="text-sm font-medium text-sky-700 hover:underline">
              Fazer uma solicitação
            </Link>
            <Link to="/minhas-solicitacoes" className="text-sm font-medium text-sky-700 hover:underline">
              Ver solicitações
            </Link>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-slate-600">Acesso restrito a contas @prefeitura.rio.</span>
            <Link to="/login" className="text-sm font-medium text-sky-700 hover:underline">
              Entrar com Google
            </Link>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          {[
            ['Multi-órgão', 'O solicitante escolhe o órgão e vê só as unidades e tipos daquele órgão.'],
            ['Base oficial', 'O SQLite guarda o original e cada alteração; a planilha é a cópia editável.'],
            ['Gestão local', 'O gestor vê a planilha do seu órgão, processa e envia o e-mail manualmente.'],
          ].map(([title, text]) => (
            <div key={title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
              <p className="mt-2 text-sm text-slate-600">{text}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
