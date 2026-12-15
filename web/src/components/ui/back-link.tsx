import { Link, type LinkProps } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

type BackLinkProps = LinkProps & {
  children: ReactNode;
  variant?: 'surface' | 'primary';
  className?: string;
};

export function BackLink({ children, variant = 'surface', className, ...props }: BackLinkProps) {
  return (
    <Link
      {...props}
      className={cn(
        'group inline-flex min-h-11 w-fit items-center gap-2 rounded-lg text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
        variant === 'primary'
          ? 'bg-action px-4 py-2 text-on-action hover:bg-action-hover'
          : 'border border-line bg-surface px-3.5 py-2 text-brand shadow-xs hover:border-brand/35 hover:bg-brand-soft/60',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid size-6 shrink-0 place-items-center rounded-full transition-transform duration-150 group-hover:-translate-x-0.5',
          variant === 'primary' ? 'bg-on-action/15' : 'bg-brand-soft text-brand',
        )}
      >
        <ArrowLeft className="size-3.5" />
      </span>
      <span>{children}</span>
    </Link>
  );
}
