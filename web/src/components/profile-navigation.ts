import { Building2, ClipboardList, ShieldCheck, UsersRound, type LucideIcon } from 'lucide-react';

import type { Me } from '@/types/api';

interface ProfileDestination {
  to: '/admin' | '/admin/usuarios' | '/admin/solicitacoes' | '/admin/auditoria' | '/minhas-solicitacoes';
  sections?: ('/admin/orgaos/$orgId' | '/gestor/orgaos/$orgId' | '/gestor/solicitacoes')[];
  label: string;
  icon: LucideIcon;
}

export function administeredOrgsLabel(orgs: Me['orgaos_administrados']) {
  return orgs?.length === 1 ? 'Órgão administrado' : 'Órgãos administrados';
}

export function profileNavigation({ role, perfil }: Me) {
  const destinations: ProfileDestination[] = [];
  const master = role === 'admin';
  const orgAdmin = perfil === 'admin_orgao';

  if (master) {
    destinations.push({
      to: '/admin',
      sections: ['/admin/orgaos/$orgId'],
      label: 'Órgãos',
      icon: Building2,
    });
    destinations.push({
      to: '/admin/usuarios',
      label: 'Usuários',
      icon: UsersRound,
    });
  }
  if (master || orgAdmin) {
    destinations.push({
      to: '/admin/solicitacoes',
      sections: ['/gestor/solicitacoes', '/gestor/orgaos/$orgId'],
      label: 'Solicitações',
      icon: ClipboardList,
    });
    if (master) {
      destinations.push({
        to: '/admin/auditoria',
        label: 'Auditoria',
        icon: ShieldCheck,
      });
    }
  } else {
    destinations.push({
      to: '/minhas-solicitacoes',
      label: 'Minhas solicitações',
      icon: ClipboardList,
    });
  }

  return destinations;
}
