import { createFileRoute } from '@tanstack/react-router';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth-provider';

export const Route = createFileRoute('/_auth/gestor')({
  component: GestorPage,
});

function GestorPage() {
  const { me } = useAuth();
  const orgs = me?.orgs ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Gestão do órgão</h1>
        <p className="mt-1 text-sm text-slate-600">
          Aqui ficam as unidades e os tipos de profissional do seu órgão. O processamento das
          solicitações é feito na planilha de cada órgão.
        </p>
      </div>

      {orgs.length === 0 ? (
        <Card>
          <CardContent className="text-sm text-slate-600">
            Você ainda não está vinculado a nenhum órgão como gestor. Peça ao administrador do GDS para
            fazer o vínculo.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {orgs.map((org) => (
            <Card key={org.id}>
              <CardHeader>
                <CardTitle className="text-base">{org.nome}</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-600">
                Unidades, tipos de profissional e link da planilha entram na próxima fase.
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
