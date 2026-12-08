import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api-client';
import type { AdminUser, AuditEventRecord, DbStatusSummary, ExportAuditRecord, Gestor, Org, OrgDetail, Profile } from '@/types/api';

// Default page size of GET /admin/users.
export const ADMIN_USERS_PAGE_LIMIT = 500;

export function useAdminOrgs(token: string | null) {
  return useQuery({
    queryKey: ['admin-orgs', token],
    queryFn: () => apiFetch<Org[]>('/admin/orgs', { token }),
    enabled: Boolean(token),
  });
}

export function useAdminOrg(token: string | null, orgId: number | null) {
  return useQuery({
    queryKey: ['admin-org', orgId, token],
    queryFn: () => apiFetch<OrgDetail>(`/admin/orgs/${orgId}`, { token }),
    enabled: Boolean(token) && Boolean(orgId),
  });
}

export function useCreateOrg(token: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { nome: string; sigla?: string }) =>
      apiFetch<Org>('/admin/orgs', { token, method: 'POST', body }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-orgs'] });
    },
  });
}

export function useUpdateOrg(token: string | null, orgId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { nome?: string; sigla?: string; ativo?: boolean }) =>
      apiFetch<Org>(`/admin/orgs/${orgId}`, { token, method: 'PATCH', body }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-orgs'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-org', orgId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });
}

export function useAddGestor(token: string | null, orgId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (email: string) =>
      apiFetch<{ ok: boolean; user_id: number }>(`/admin/orgs/${orgId}/gestores`, {
        token,
        method: 'POST',
        body: { email },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-org', orgId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });
}

export function useRemoveGestor(token: string | null, orgId: number) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: number) =>
      apiFetch<{ ok: boolean }>(`/admin/orgs/${orgId}/gestores/${userId}`, {
        token,
        method: 'DELETE',
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-org', orgId] });
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });
}

export function useAdminUsers(token: string | null) {
  return useQuery({
    queryKey: ['admin-users', token],
    queryFn: () => apiFetch<AdminUser[]>('/admin/users', { token }),
    enabled: Boolean(token),
  });
}

export function useUpdateUserRole(token: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, perfil, org_id }: { userId: number; perfil: Profile; org_id?: number }) =>
      apiFetch<AdminUser>(`/admin/users/${userId}`, {
        token,
        method: 'PATCH',
        body: org_id ? { perfil, org_id } : { perfil },
      }),
    onSuccess: async (updated) => {
      const queryKey = ['admin-users', token];
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<AdminUser[]>(queryKey, (users) =>
        users?.map((user) => user.id === updated.id ? updated : user),
      );
      await queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useCreateUser(token: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ email, nome, perfil, org_id, password }: {
      email: string;
      nome?: string;
      perfil: Profile;
      org_id?: number;
      password: string;
    }) =>
      apiFetch<AdminUser>('/admin/users', {
        token,
        method: 'POST',
        body: { email, nome, perfil, ...(org_id ? { org_id } : {}), password },
      }),
    onSuccess: async (created) => {
      const queryKey = ['admin-users', token];
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<AdminUser[]>(queryKey, (users) =>
        users ? [...users, created].sort((a, b) => a.email.localeCompare(b.email)) : [created],
      );
      await queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useSetUserPassword(token: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, password }: { userId: number; password: string }) =>
      apiFetch<AdminUser>(`/admin/users/${userId}/password`, {
        token,
        method: 'POST',
        body: { password },
      }),
    onSuccess: async (updated) => {
      const queryKey = ['admin-users', token];
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<AdminUser[]>(queryKey, (users) =>
        users?.map((user) => user.id === updated.id ? updated : user),
      );
      await queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useToggleUserActive(token: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, ativo }: { userId: number; ativo: boolean }) =>
      apiFetch<AdminUser>(`/admin/users/${userId}`, {
        token,
        method: 'PATCH',
        body: { ativo },
      }),
    onSuccess: async (updated) => {
      const queryKey = ['admin-users', token];
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<AdminUser[]>(queryKey, (users) =>
        users?.map((user) => user.id === updated.id ? updated : user),
      );
      await queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useDeleteUser(token: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userId: number) =>
      apiFetch<void>(`/admin/users/${userId}`, {
        token,
        method: 'DELETE',
      }),
    onSuccess: async (_data, userId) => {
      const queryKey = ['admin-users', token];
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<AdminUser[]>(queryKey, (users) =>
        users?.filter((user) => user.id !== userId),
      );
      await queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useDbStatus(token: string | null) {
  return useQuery({
    queryKey: ['admin-db-status', token],
    queryFn: () => apiFetch<DbStatusSummary>('/admin/db-status', { token }),
    enabled: Boolean(token),
  });
}

export function useExportAudit(token: string | null, limit = 10) {
  return useQuery({
    queryKey: ['admin-export-audit', token, limit],
    queryFn: () => apiFetch<ExportAuditRecord[]>(`/admin/audit/exports?limit=${limit}`, { token }),
    enabled: Boolean(token),
  });
}

export function useAuditEvents(token: string | null, limit = 200) {
  return useQuery({
    queryKey: ['admin-audit-events', token, limit],
    queryFn: () => apiFetch<AuditEventRecord[]>(`/admin/audit/events?limit=${limit}`, { token }),
    enabled: Boolean(token),
  });
}

export type { Gestor };
