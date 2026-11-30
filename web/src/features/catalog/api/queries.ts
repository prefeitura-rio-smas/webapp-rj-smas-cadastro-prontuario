import { useQuery } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api-client';
import type { Org, ProfessionalType, Unit } from '@/types/api';

export function useOrgs(token: string | null) {
  return useQuery({
    queryKey: ['orgs', token],
    queryFn: () => apiFetch<Org[]>('/orgs', { token }),
    enabled: Boolean(token),
    staleTime: 5 * 60_000,
  });
}

export function useUnits(token: string | null, orgId: number | null) {
  return useQuery({
    queryKey: ['units', orgId, token],
    queryFn: () => apiFetch<Unit[]>(`/orgs/${orgId}/units`, { token }),
    enabled: Boolean(token) && Boolean(orgId),
    staleTime: 5 * 60_000,
  });
}

export function useProfessionalTypes(token: string | null, orgId: number | null) {
  return useQuery({
    queryKey: ['professional-types', orgId, token],
    queryFn: () => apiFetch<ProfessionalType[]>(`/orgs/${orgId}/professional-types`, { token }),
    enabled: Boolean(token) && Boolean(orgId),
    staleTime: 5 * 60_000,
  });
}
