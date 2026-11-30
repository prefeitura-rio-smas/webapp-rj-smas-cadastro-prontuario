import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api-client';
import type { RequestCreate, RequestRecord } from '@/types/api';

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
