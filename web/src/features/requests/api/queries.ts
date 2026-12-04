import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api-client';
import type { RequestCreate, RequestRecord } from '@/types/api';

// Default page size of GET /requests.
export const REQUESTS_PAGE_LIMIT = 500;

export function useRequests(token: string | null) {
  return useQuery({
    queryKey: ['requests', token],
    queryFn: () => apiFetch<RequestRecord[]>('/requests', { token }),
    enabled: Boolean(token),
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
      status: string;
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
  });
}
