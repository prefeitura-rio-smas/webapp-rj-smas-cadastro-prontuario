import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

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

export function useAdminUnits(token: string | null, orgId: number | null) {
  return useQuery({
    queryKey: ['admin-units', orgId, token],
    queryFn: () => apiFetch<Unit[]>(`/admin/orgs/${orgId}/units`, { token }),
    enabled: Boolean(token) && Boolean(orgId),
  });
}

export function useAdminProfessionalTypes(token: string | null, orgId: number | null) {
  return useQuery({
    queryKey: ['admin-types', orgId, token],
    queryFn: () => apiFetch<ProfessionalType[]>(`/admin/orgs/${orgId}/professional-types`, {
      token,
    }),
    enabled: Boolean(token) && Boolean(orgId),
  });
}

export function useCreateUnit(token: string | null, orgId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { nome: string; ordem?: number }) =>
      apiFetch<Unit>(`/admin/orgs/${orgId}/units`, { token, method: 'POST', body }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-units', orgId] });
      void queryClient.invalidateQueries({ queryKey: ['units', orgId] });
    },
  });
}

export function useUpdateUnit(token: string | null, orgId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ unitId, body }: { unitId: number; body: { nome?: string; ativo?: boolean } }) =>
      apiFetch<Unit>(`/admin/orgs/${orgId}/units/${unitId}`, {
        token,
        method: 'PATCH',
        body,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-units', orgId] });
      void queryClient.invalidateQueries({ queryKey: ['units', orgId] });
    },
  });
}

export function useCreateProfessionalType(token: string | null, orgId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { nome: string; ordem?: number }) =>
      apiFetch<ProfessionalType>(`/admin/orgs/${orgId}/professional-types`, {
        token,
        method: 'POST',
        body,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-types', orgId] });
      void queryClient.invalidateQueries({ queryKey: ['professional-types', orgId] });
    },
  });
}

export function useUpdateProfessionalType(token: string | null, orgId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      typeId,
      body,
    }: {
      typeId: number;
      body: { nome?: string; ativo?: boolean };
    }) =>
      apiFetch<ProfessionalType>(`/admin/orgs/${orgId}/professional-types/${typeId}`, {
        token,
        method: 'PATCH',
        body,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-types', orgId] });
      void queryClient.invalidateQueries({ queryKey: ['professional-types', orgId] });
    },
  });
}
