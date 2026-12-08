import { createRootRoute, Link, Outlet, redirect, useLocation } from '@tanstack/react-router';
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools';

import { AppShell } from '@/components/app-shell';
import { modeRedirect } from '@/config/app-mode';
import { env } from '@/config/env';
import { useAuth } from '@/features/auth/auth-provider';
import { resolvePanelMe } from '@/features/auth/panel-access';

export const Route = createRootRoute({
  beforeLoad: ({ location }) => {
    const target = modeRedirect(env.appMode, location.pathname);
    if (target) throw redirect({ to: target, replace: true });
  },
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
});

function RootComponent() {
  const { user, me, isLoading } = useAuth();
  const outlet = <Outlet />;
  const pathname = useLocation({ select: (location) => location.pathname });
  const isPublicForm = pathname.startsWith('/cadastro');
  const isRequesterTracking = pathname.startsWith('/minhas-solicitacoes');
  const shellMe = isRequesterTracking ? (user && me && !isLoading ? me : null) : resolvePanelMe(me);

  return (
    <>
      {!isPublicForm && shellMe ? <AppShell me={shellMe}>{outlet}</AppShell> : outlet}
      {import.meta.env.DEV ? <TanStackRouterDevtools position="bottom-right" /> : null}
    </>
  );
}

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-bold text-ink">Página não encontrada</h1>
      <p className="text-sm text-muted">O endereço informado não existe.</p>
      <Link
        to="/"
        className="rounded-lg bg-action px-4 py-2 text-sm font-medium text-on-action hover:bg-action-hover"
      >
        Voltar ao início
      </Link>
    </div>
  );
}
