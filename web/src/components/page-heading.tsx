import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export function PageHeading({ title, description, className, children }: {
  title: string;
  description?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <header className={cn('flex flex-col gap-4 rounded-xl border border-line bg-brand-soft px-4 py-5 sm:px-6 sm:py-6',
      children && 'sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0 space-y-2">
        <h1 className="wrap-anywhere text-2xl font-bold tracking-tight text-brand sm:text-3xl">{title}</h1>
        {description && <p className="max-w-prose text-sm leading-relaxed text-muted">{description}</p>}
      </div>
      {children}
    </header>
  );
}
