import { Monitor, Smartphone, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import type { InstallPlatform } from '@/features/pwa/use-pwa-install';

type Tab = 'mobile' | 'desktop';

export function InstallInstructionsDialog({
  platform,
  onClose,
}: {
  platform: InstallPlatform;
  onClose: () => void;
}) {
  const defaultTab: Tab = platform === 'ios-safari' || platform === 'android-manual' ? 'mobile' : 'desktop';
  const [tab, setTab] = useState<Tab>(defaultTab);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panelRef.current?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <Card
        role="dialog"
        aria-modal="true"
        aria-labelledby="instalar-atalho-titulo"
        aria-describedby="instalar-atalho-descricao"
        className="w-full max-w-md space-y-4 p-6 text-left"
      >
        <div ref={panelRef} tabIndex={-1} className="space-y-4 outline-none">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <img
                src="/icons/icon.svg"
                alt=""
                width={40}
                height={40}
                className="size-10 shrink-0 rounded-xl shadow-xs"
              />
              <div>
                <h2 id="instalar-atalho-titulo" className="text-lg font-bold text-brand">
                  Criar atalho na tela inicial
                </h2>
                <p id="instalar-atalho-descricao" className="text-xs text-muted">
                  Acesse o Cadastro PCSS direto do seu dispositivo, sem precisar digitar o endereço.
                </p>
              </div>
            </div>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Fechar instruções"
              className="min-h-9 w-9 shrink-0 px-0"
              onClick={onClose}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-surface-muted p-1" role="tablist" aria-label="Tipo de dispositivo">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'mobile'}
              onClick={() => setTab('mobile')}
              className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors ${
                tab === 'mobile' ? 'bg-surface text-brand shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              <Smartphone className="size-4" aria-hidden="true" />
              Celular
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'desktop'}
              onClick={() => setTab('desktop')}
              className={`inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors ${
                tab === 'desktop' ? 'bg-surface text-brand shadow-xs' : 'text-muted hover:text-ink'
              }`}
            >
              <Monitor className="size-4" aria-hidden="true" />
              Computador
            </button>
          </div>

          {tab === 'mobile' ? (
            <div className="space-y-3 text-sm leading-relaxed text-ink">
              {platform === 'ios-safari' ? (
                <div className="space-y-2">
                  <p className="font-semibold text-brand">No iPhone ou iPad (Safari)</p>
                  <ol className="list-decimal space-y-1.5 pl-5 text-muted">
                    <li>Toque no botão <strong className="text-ink">Compartilhar</strong> (quadrado com seta para cima) na barra do Safari.</li>
                    <li>Role as opções e toque em <strong className="text-ink">Adicionar à Tela de Início</strong>.</li>
                    <li>Confirme tocando em <strong className="text-ink">Adicionar</strong>.</li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <p className="font-semibold text-brand">No Android (Chrome / Edge)</p>
                    <ol className="list-decimal space-y-1.5 pl-5 text-muted">
                      <li>Toque no menu <strong className="text-ink">⋮</strong> no canto superior direito do navegador.</li>
                      <li>Toque em <strong className="text-ink">Adicionar à tela inicial</strong> ou <strong className="text-ink">Instalar aplicativo</strong>.</li>
                      <li>Confirme para criar o ícone <strong className="text-ink">Cadastro PCSS</strong>.</li>
                    </ol>
                  </div>
                  <div className="space-y-1.5 border-t border-line pt-3">
                    <p className="font-semibold text-brand">No iPhone ou iPad (Safari)</p>
                    <p className="text-muted">
                      Toque em <strong className="text-ink">Compartilhar</strong> → <strong className="text-ink">Adicionar à Tela de Início</strong> → <strong className="text-ink">Adicionar</strong>.
                    </p>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3 text-sm leading-relaxed text-ink">
              {platform === 'macos-safari' ? (
                <div className="space-y-2">
                  <p className="font-semibold text-brand">No Mac (Safari)</p>
                  <ol className="list-decimal space-y-1.5 pl-5 text-muted">
                    <li>Na barra superior do Safari, clique em <strong className="text-ink">Arquivo</strong>.</li>
                    <li>Escolha <strong className="text-ink">Adicionar ao Dock…</strong>.</li>
                    <li>Clique em <strong className="text-ink">Adicionar</strong> para fixar o atalho.</li>
                  </ol>
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <p className="font-semibold text-brand">No Chrome ou Edge (Windows, Mac e Linux)</p>
                    <ol className="list-decimal space-y-1.5 pl-5 text-muted">
                      <li>Clique no ícone de <strong className="text-ink">instalar aplicativo</strong> no lado direito da barra de endereço.</li>
                      <li>Ou abra o menu <strong className="text-ink">⋮</strong> → <strong className="text-ink">Transmitir, salvar e compartilhar</strong> → <strong className="text-ink">Instalar página como aplicativo</strong> (ou <strong className="text-ink">Criar atalho</strong>).</li>
                      <li>Confirme para fixar o atalho na Área de Trabalho ou Menu Iniciar.</li>
                    </ol>
                  </div>
                  <div className="space-y-1.5 border-t border-line pt-3">
                    <p className="font-semibold text-brand">No Mac (Safari)</p>
                    <p className="text-muted">
                      Menu <strong className="text-ink">Arquivo</strong> → <strong className="text-ink">Adicionar ao Dock</strong>.
                    </p>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="flex justify-end pt-1">
            <Button onClick={onClose}>Entendi</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
