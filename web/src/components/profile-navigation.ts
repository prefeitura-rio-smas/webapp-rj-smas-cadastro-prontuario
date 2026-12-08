import { Building2, ClipboardList, ShieldCheck, UsersRound, type LucideIcon } from 'lucide-react';

import type { Me } from '@/types/api';

interface ProfileDestination {
  to: '/admin' | '/admin/usuarios' | '/admin/solicitacoes' | '/admin/auditoria' | '/gestor' | '/gestor/solicitacoes' | '/minhas-solicitacoes';
  sections?: ('/admin/orgaos/$orgId' | '/gestor/orgaos/$orgId' | '/gestor/solicitacoes')[];
  label: string;
  icon: LucideIcon;
}

export function administeredOrgsLabel(orgs: Me['orgaos_administrados']) {
  return orgs?.length === 1 ? 'Órgão administrado' : 'Órgãos administrados';
}

export function profileNavigation({ role, perfil, orgaos_administrados }: Me) {
  const destinations: ProfileDestination[] = [];
  const master = role === 'admin';
  const orgAdmin = perfil === 'admin_orgao';

  if (master || orgAdmin) {
    destinations.push({
      to: '/admin',
      sections: master ? ['/admin/orgaos/$orgId'] : ['/admin/orgaos/$orgId', '/gestor/orgaos/$orgId'],
      label: master ? 'Órgãos' : administeredOrgsLabel(orgaos_administrados),
      icon: Building2,
    });
  }
  if (master) {
    destinations.push({
      to: '/admin/usuarios',
      label: 'Usuários',
      icon: UsersRound,
    });
  }
  if (role === 'gestor' && !orgAdmin) {
    destinations.push({
      to: '/gestor',
      sections: ['/gestor/orgaos/$orgId'],
      label: 'Meus órgãos',
      icon: Building2,
    });
  }

  if (master || orgAdmin) {
    destinations.push({
      to: '/admin/solicitacoes',
      sections: ['/gestor/solicitacoes'],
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
  } else if (role === 'gestor') {
    destinations.push({
      to: '/gestor/solicitacoes',
      label: 'Solicitações',
      icon: ClipboardList,
    });
  } else {
    destinations.push({
      to: '/minhas-solicitacoes',
      label: 'Minhas solicitações',
      icon: ClipboardList,
    });
  }

  return destinations;
}
