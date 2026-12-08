import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiFetch } from '@/lib/api-client';
import type { Gestor } from '@/types/api';

export function OrgAdmins({ orgId, token }: { orgId: number; token: string | null }) {
  const [email, setEmail] = useState('');
  const client = useQueryClient();
  const key = ['org-admins', orgId, token];
  const path = `/admin/orgs/${orgId}/administradores`;
  const admins = useQuery({ queryKey: key, queryFn: () => apiFetch<Gestor[]>(path, { token }) });
  const change = useMutation({
    mutationFn: (id?: number) => id === undefined
      ? apiFetch(path, { token, method: 'POST', body: { email } })
      : apiFetch(`${path}/${id}`, { token, method: 'DELETE' }),
    onSuccess: () => {
      setEmail('');
      void client.invalidateQueries({ queryKey: key });
      void client.invalidateQueries({ queryKey: ['admin-users'] });
    },
  });
  return (
    <Card>
      <CardHeader><CardTitle>Administradores do órgão</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault();
          change.mutate(undefined);
        }}>
          <div className="flex w-full min-w-0 flex-col gap-1 sm:w-auto sm:flex-1">
            <Label htmlFor="org-admin-email">E-mail institucional</Label>
            <Input id="org-admin-email" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <Button type="submit" disabled={change.isPending}>Vincular administrador</Button>
        </form>
        {admins.isPending && <p role="status" className="text-sm text-muted">Carregando…</p>}
        {(admins.error || change.error) && <p role="alert" className="text-sm text-error">{(admins.error ?? change.error)?.message}</p>}
        {admins.data?.length === 0 && <p className="text-sm text-muted">Nenhum administrador vinculado.</p>}
        <ul className="divide-y divide-line">
          {(admins.data ?? []).map((admin) => (
            <li className="flex flex-wrap items-center justify-between gap-2 py-2" key={admin.user_id}>
              <span className="text-sm wrap-anywhere">{admin.email}</span>
              <Button variant="outline" size="sm" disabled={change.isPending}
                onClick={() => change.mutate(admin.user_id)}>Revogar vínculo</Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
