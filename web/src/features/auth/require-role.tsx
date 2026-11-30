import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FullPageLoader } from '@/components/ui/spinner';
import { useAuth } from '@/features/auth/auth-provider';
import type { Role } from '@/types/api';

export function AccessDenied() {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Acesso não autorizado</CardTitle>
        <CardDescription>Sua conta não tem permissão para esta área.</CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-slate-600">
        Se isso estiver errado, peça ao administrador do GDS para revisar seu vínculo.
      </CardContent>
    </Card>
  );
}

export function AuthGateMessage({
  error,
  onRetry,
}: {
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Não foi possível entrar</CardTitle>
          <CardDescription>
            {error ?? 'O login com Google não retornou uma conta @prefeitura.rio.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Button onClick={onRetry}>Tentar novamente</Button>
          <p className="text-xs text-slate-500">
            Use uma conta institucional @prefeitura.rio. O acesso é restrito ao domínio.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { me, isLoading } = useAuth();

  if (isLoading || !me) return <FullPageLoader />;
  if (!roles.includes(me.role)) return <AccessDenied />;
  return <>{children}</>;
}
