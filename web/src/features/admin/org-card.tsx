import type { ReactNode } from 'react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export const orgCardLink = 'inline-flex min-h-11 items-center text-sm font-medium text-brand hover:underline';

export function OrgCard({ name, children }: { name: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base wrap-anywhere">{name}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-x-4 gap-y-1 py-2 sm:py-3">
        {children}
      </CardContent>
    </Card>
  );
}
