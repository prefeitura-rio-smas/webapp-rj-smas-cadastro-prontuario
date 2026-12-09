import { cn } from '@/lib/utils';

export function InstitutionalLogo({ onBlue = false, className }: { onBlue?: boolean; className?: string }) {
  return (
    <span role="img" aria-label="Prefeitura do Rio — Assistência Social"
      className={cn('block w-56', className)}>
      {!onBlue && (
        <img src="/assets/smas-assinatura-azul.png" alt="" width={1557} height={310}
          className="logo-light h-auto w-full" />
      )}
      <img src="/assets/smas-assinatura-branca.png" alt="" width={1557} height={310}
        className={cn('h-auto w-full', !onBlue && 'logo-dark')} />
    </span>
  );
}
