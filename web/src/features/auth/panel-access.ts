import type { Me } from '@/types/api';

export const OPEN_PANEL_ME: Me = {
  email: 'painel@prefeitura.rio',
  nome: 'Painel',
  role: 'admin',
  perfil: 'master',
  orgs: [],
  orgaos_administrados: [],
  pode_solicitar_para_qualquer_orgao: true,
};

export function hasPanelProfile(me: Me | null): me is Me {
  return Boolean(me && (me.role === 'admin' || me.role === 'gestor' || me.perfil === 'admin_orgao'));
}

export function resolvePanelMe(me: Me | null): Me {
  return hasPanelProfile(me) ? me : OPEN_PANEL_ME;
}

export function resolvePanelToken(me: Me | null, token: string | null): string | null {
  return hasPanelProfile(me) ? token : null;
}
