import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { env } from '@/config/env';
import { ApiError, apiFetch, notifyUnauthorized } from '@/lib/api-client';
import type { RequestCreate, RequestRecord, RequestStatus } from '@/types/api';

// Default page size of GET /requests.
export const REQUESTS_PAGE_LIMIT = 2000;

export function useRequests(token: string | null) {
  return useQuery({
    queryKey: ['requests', token],
    queryFn: () => apiFetch<RequestRecord[]>('/requests', { token }),
    enabled: Boolean(token),
    refetchInterval: ({ state }) => state.data?.some((request) => request.notificacao_conclusao === 'pendente') ? 10_000 : false,
  });
}

export function useCreateRequest(token: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: RequestCreate) =>
      apiFetch<RequestRecord>('/requests', { token, method: 'POST', body }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['requests'] });
    },
  });
}

export function useUpdateRequestStatus(token: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      requestId,
      status,
      email_enviado,
      obs,
    }: {
      requestId: number;
      status: RequestStatus;
      email_enviado?: string;
      obs?: string;
    }) =>
      apiFetch<RequestRecord>(`/requests/${requestId}/status`, {
        token,
        method: 'PATCH',
        body: { status, ...(email_enviado !== undefined ? { email_enviado } : {}), ...(obs !== undefined ? { obs } : {}) },
      }),
    onSuccess: async (updated) => {
      const queryKey = ['requests', token];
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<RequestRecord[]>(queryKey, (records) =>
        records?.map((record) => record.id === updated.id ? updated : record),
      );
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: ['requests', token] });
      }
    },
  });
}

export function useAnonymizeRequest(token: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (requestId: number) =>
      apiFetch<RequestRecord>(`/requests/${requestId}/anonymize`, {
        token,
        method: 'POST',
      }),
    onSuccess: async (updated) => {
      const queryKey = ['requests', token];
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueryData<RequestRecord[]>(queryKey, (records) =>
        records?.map((record) => record.id === updated.id ? updated : record),
      );
      await queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useRequestStatusActions(token: string | null) {
  const update = useUpdateRequestStatus(token);
  return {
    token,
    updatingId: update.isPending ? update.variables.requestId : undefined,
    statusError: update.error,
    failedObservationId: update.isError && update.variables.obs !== undefined ? update.variables.requestId : undefined,
    onStatusChange: (requestId: number, status: RequestStatus, obs?: string, onSuccess?: () => void) =>
      update.mutate({ requestId, status, obs }, { onSuccess }),
  };
}

export async function exportRequestsFile(
  token: string | null,
  options: {
    format: 'csv' | 'json';
    requestIds?: number[];
    orgId?: number;
    status?: RequestStatus;
    since?: string;
    until?: string;
  },
) {
  const params = new URLSearchParams({ format: options.format });
  const response = await fetch(`${env.apiUrl}/requests/export?${params.toString()}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      request_ids: options.requestIds ?? null,
      org_id: options.orgId,
      status: options.status,
      since: options.since,
      until: options.until,
    }),
  });
  if (!response.ok) {
    if (response.status === 401 && token) {
      notifyUnauthorized(token);
    }
    throw new ApiError(response.status, 'Não foi possível exportar as solicitações.');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `solicitacoes-${stamp}.${options.format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
