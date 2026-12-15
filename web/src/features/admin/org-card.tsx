import { Building2 } from 'lucide-react';
import type { ReactNode } from 'react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export const orgCardLink = 'inline-flex min-h-11 items-center text-sm font-medium text-brand hover:underline';

export function OrgCard({ name, description, children }: { name: string; description?: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col overflow-hidden md:flex-row md:items-center md:justify-between">
      <CardHeader className="min-w-0 flex-row items-start gap-3 border-0 sm:items-center">
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
          <Building2 className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <CardTitle className="wrap-anywhere text-ink">{name}</CardTitle>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 border-t border-line bg-surface-muted py-3 sm:flex-row sm:py-3 md:shrink-0 md:border-0 md:bg-surface">
        {children}
      </CardContent>
    </Card>
  );
}
