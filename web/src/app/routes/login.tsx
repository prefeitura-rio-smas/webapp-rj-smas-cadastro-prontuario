import { createFileRoute, Link, Navigate } from '@tanstack/react-router';
import { LogIn } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { isFirebaseConfigured } from '@/config/env';
import { useAuth } from '@/features/auth/auth-provider';

export const Route = createFileRoute('/login')({
  component: LoginPage,
});

function LoginPage() {
  const { user, signIn, error, isLoading } = useAuth();

  if (!isLoading && user) return <Navigate to="/" />;

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">
            Cadastro Prontuário Social
          </p>
          <CardTitle>Entrar na plataforma</CardTitle>
          <CardDescription>
            Use sua conta institucional @prefeitura.rio. Outros domínios são recusados.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!isFirebaseConfigured ? (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Firebase ainda não configurado neste ambiente. Preencha o <code>.env.local</code> com as
              chaves do projeto.
            </p>
          ) : null}

          <Button
            size="lg"
            disabled={!isFirebaseConfigured}
            onClick={() => void signIn()}
            className="w-full"
          >
            <LogIn className="h-4 w-4" aria-hidden="true" />
            Entrar com Google
          </Button>

          {error ? <p className="text-sm text-red-700">{error}</p> : null}

          <Link to="/" className="text-center text-sm text-slate-600 hover:text-slate-900">
            Voltar ao início
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
