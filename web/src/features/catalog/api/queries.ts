import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api-client';
import type { Org, ProfessionalType, Unit } from '@/types/api';

type CatalogResource = {
  endpoint: 'units' | 'professional-types';
  publicKey: 'units' | 'professional-types';
  adminKey: 'admin-units' | 'admin-types';
};

const UNIT_RESOURCE: CatalogResource = {
  endpoint: 'units',
  publicKey: 'units',
  adminKey: 'admin-units',
};

const TYPE_RESOURCE: CatalogResource = {
  endpoint: 'professional-types',
  publicKey: 'professional-types',
  adminKey: 'admin-types',
};

function invalidateCatalog(queryClient: QueryClient, resource: CatalogResource, orgId: number) {
  void queryClient.invalidateQueries({ queryKey: [resource.adminKey, orgId] });
  void queryClient.invalidateQueries({ queryKey: [resource.publicKey, orgId] });
  void queryClient.invalidateQueries({ queryKey: ['admin-org', orgId] });
}

export function useOrgs(token: string | null) {
  return useQuery({
    queryKey: ['orgs', token],
    queryFn: () => apiFetch<Org[]>('/orgs', { token }),
    staleTime: 5 * 60_000,
  });
}

function usePublicCatalog<T>(resource: CatalogResource, token: string | null, orgId: number | null) {
  return useQuery({
    queryKey: [resource.publicKey, orgId, token],
    queryFn: () => apiFetch<T[]>(`/orgs/${orgId}/${resource.endpoint}`, { token }),
    enabled: Boolean(orgId),
    staleTime: 5 * 60_000,
  });
}

function useAdminCatalog<T>(resource: CatalogResource, token: string | null, orgId: number | null) {
  return useQuery({
    queryKey: [resource.adminKey, orgId, token],
    queryFn: () => apiFetch<T[]>(`/admin/orgs/${orgId}/${resource.endpoint}`, { token }),
    enabled: Boolean(token) && Boolean(orgId),
  });
}

export function useUnits(token: string | null, orgId: number | null) {
  return usePublicCatalog<Unit>(UNIT_RESOURCE, token, orgId);
}

export function useProfessionalTypes(token: string | null, orgId: number | null) {
  return usePublicCatalog<ProfessionalType>(TYPE_RESOURCE, token, orgId);
}

export function useAdminUnits(token: string | null, orgId: number | null) {
  return useAdminCatalog<Unit>(UNIT_RESOURCE, token, orgId);
}

export function useAdminProfessionalTypes(token: string | null, orgId: number | null) {
  return useAdminCatalog<ProfessionalType>(TYPE_RESOURCE, token, orgId);
}

export function useCreateUnit(token: string | null, orgId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { nome: string; ordem?: number }) =>
      apiFetch<Unit>(`/admin/orgs/${orgId}/units`, { token, method: 'POST', body }),
    onSuccess: () => invalidateCatalog(queryClient, UNIT_RESOURCE, orgId),
  });
}

export function useUpdateUnit(token: string | null, orgId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ unitId, body }: { unitId: number; body: { nome?: string; ativo?: boolean } }) =>
      apiFetch<Unit>(`/admin/orgs/${orgId}/units/${unitId}`, { token, method: 'PATCH', body }),
    onSuccess: () => invalidateCatalog(queryClient, UNIT_RESOURCE, orgId),
  });
}

export function useCreateProfessionalType(token: string | null, orgId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { nome: string; ordem?: number }) =>
      apiFetch<ProfessionalType>(`/admin/orgs/${orgId}/professional-types`, { token, method: 'POST', body }),
    onSuccess: () => invalidateCatalog(queryClient, TYPE_RESOURCE, orgId),
  });
}

export function useUpdateProfessionalType(token: string | null, orgId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ typeId, body }: { typeId: number; body: { nome?: string; ativo?: boolean } }) =>
      apiFetch<ProfessionalType>(`/admin/orgs/${orgId}/professional-types/${typeId}`, { token, method: 'PATCH', body }),
    onSuccess: () => invalidateCatalog(queryClient, TYPE_RESOURCE, orgId),
  });
}
