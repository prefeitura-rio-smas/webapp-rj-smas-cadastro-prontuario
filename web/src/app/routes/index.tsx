import { createFileRoute, Navigate } from '@tanstack/react-router';

import { MasterDashboard } from '@/features/admin/master-dashboard';
import { useAuth } from '@/features/auth/auth-provider';
import { resolvePanelMe, resolvePanelToken } from '@/features/auth/panel-access';

export const Route = createFileRoute('/')({
  component: HomePage,
});

function HomePage() {
  const { me, token } = useAuth();
  const panelMe = resolvePanelMe(me);
  const panelToken = resolvePanelToken(me, token);

  if (panelMe.role !== 'admin') {
    if (panelMe.perfil === 'admin_orgao') {
      return <Navigate to="/admin/painel" replace />;
    }
    if (panelMe.role === 'gestor') {
      return <Navigate to="/gestor/solicitacoes" search={{ tipo: 'cadastro' }} replace />;
    }
  }

  return <MasterDashboard token={panelToken} />;
}
