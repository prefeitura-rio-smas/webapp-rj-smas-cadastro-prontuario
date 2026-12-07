import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ApiError, apiFetch } from '@/lib/api-client';
import type { RequestCreate, RequestRecord, RequestStatus } from '@/types/api';

// Default page size of GET /requests.
export const REQUESTS_PAGE_LIMIT = 2000;

export function useRequests(token: string | null, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['requests', token],
    queryFn: () => apiFetch<RequestRecord[]>('/requests', { token }),
    enabled: options?.enabled ?? true,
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
    }: {
      requestId: number;
      status: RequestStatus;
      email_enviado?: string;
    }) =>
      apiFetch<RequestRecord>(`/requests/${requestId}/status`, {
        token,
        method: 'PATCH',
        body: { status, email_enviado },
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

export function useRequestStatusActions(token: string | null) {
  const update = useUpdateRequestStatus(token);
  return {
    updatingId: update.isPending ? update.variables.requestId : undefined,
    statusError: update.error,
    onStatusChange: (requestId: number, status: RequestStatus) => update.mutate({ requestId, status }),
  };
}
