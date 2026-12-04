import { cn } from '@/lib/utils';

export function InstitutionalLogo({ onBlue = false, className }: { onBlue?: boolean; className?: string }) {
  return (
    <span role="img" aria-label="Prefeitura do Rio, Assistência Social e Gerência de Dados e Sistemas"
      className={cn('block w-56', className)}>
      {!onBlue && (
        <img src="/assets/gdados-assinatura-azul.png" alt="" width={2172} height={724}
          className="logo-light h-auto w-full" />
      )}
      <img src="/assets/gdados-assinatura-branca.png" alt="" width={2172} height={724}
        className={cn('h-auto w-full', !onBlue && 'logo-dark')} />
    </span>
  );
}
