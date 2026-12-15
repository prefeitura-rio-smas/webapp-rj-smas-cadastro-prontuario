import { createRootRoute, Outlet, useLocation } from '@tanstack/react-router';
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools';

import { AppShell } from '@/components/app-shell';
import { BackLink } from '@/components/ui/back-link';
import { useAuth } from '@/features/auth/auth-provider';

export const Route = createRootRoute({
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootComponent() {
  const { user, me, isLoading } = useAuth();
  const outlet = <Outlet />;
  const isPublicForm = useLocation({ select: (location) => location.pathname.startsWith('/cadastro') });

  return (
    <>
      {user && me && !isLoading && !isPublicForm ? <AppShell me={me}>{outlet}</AppShell> : outlet}
      {import.meta.env.DEV ? <TanStackRouterDevtools position="bottom-right" /> : null}
    </>
  );
}

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-bold text-ink">Página não encontrada</h1>
      <p className="text-sm text-muted">O endereço informado não existe.</p>
      <BackLink to="/" variant="primary">
        Voltar ao início
      </BackLink>
    </div>
  );
}
