import { Download } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { InstallInstructionsDialog } from '@/features/pwa/install-instructions-dialog';
import { usePwaInstall } from '@/features/pwa/use-pwa-install';
import { cn } from '@/lib/utils';

export function InstallAppButton({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const { isInstalled, canNativeInstall, platform, promptInstall } = usePwaInstall();
  const [showInstructions, setShowInstructions] = useState(false);

  if (isInstalled) return null;

  async function handleClick() {
    if (canNativeInstall) {
      const outcome = await promptInstall();
      if (outcome !== 'unavailable') return;
    }
    setShowInstructions(true);
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        aria-label="Criar atalho na tela inicial"
        title="Criar atalho na tela inicial"
        className={cn(compact && 'px-2.5 sm:px-3', className)}
        onClick={() => void handleClick()}
      >
        <Download className="size-4 shrink-0" aria-hidden="true" />
        <span className={compact ? 'hidden sm:inline' : undefined}>Criar atalho</span>
      </Button>

      {showInstructions ? (
        <InstallInstructionsDialog
          platform={platform}
          onClose={() => setShowInstructions(false)}
        />
      ) : null}
    </>
  );
}
