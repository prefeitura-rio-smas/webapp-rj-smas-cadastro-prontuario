import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { InstallAppButton } from '@/features/pwa/install-app-button';
import {
  resetPwaInstallStoreForTests,
  type BeforeInstallPromptEvent,
} from '@/features/pwa/use-pwa-install';

const originalMatchMedia = window.matchMedia;
const originalUserAgent = navigator.userAgent;

function stubMatchMedia(standalone: boolean) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: standalone && query.includes('standalone'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as typeof window.matchMedia;
}

afterEach(() => {
  cleanup();
  resetPwaInstallStoreForTests();
  window.matchMedia = originalMatchMedia;
  Object.defineProperty(navigator, 'userAgent', {
    value: originalUserAgent,
    configurable: true,
  });
  vi.restoreAllMocks();
});

describe('PWA install flow', () => {
  it('dispara o prompt nativo quando beforeinstallprompt está disponível e oculta o botão após aceitar', async () => {
    const user = userEvent.setup();
    stubMatchMedia(false);
    render(<InstallAppButton />);

    const prompt = vi.fn().mockResolvedValue(undefined);
    const event = new Event('beforeinstallprompt', { cancelable: true }) as BeforeInstallPromptEvent;
    Object.defineProperties(event, {
      platforms: { value: ['web'] },
      prompt: { value: prompt },
      userChoice: { value: Promise.resolve({ outcome: 'accepted', platform: 'web' }) },
    });

    act(() => {
      window.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(true);

    const button = screen.getByRole('button', { name: 'Criar atalho na tela inicial' });
    await user.click(button);

    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: 'Criar atalho na tela inicial' })).not.toBeInTheDocument();
  });

  it('oculta o botão quando o app já está aberto em modo standalone', () => {
    stubMatchMedia(true);
    render(<InstallAppButton />);

    expect(screen.queryByRole('button', { name: 'Criar atalho na tela inicial' })).not.toBeInTheDocument();
  });

  it('oculta o botão ao receber o evento appinstalled', () => {
    stubMatchMedia(false);
    render(<InstallAppButton />);

    expect(screen.getByRole('button', { name: 'Criar atalho na tela inicial' })).toBeVisible();
    act(() => {
      window.dispatchEvent(new Event('appinstalled'));
    });

    expect(screen.queryByRole('button', { name: 'Criar atalho na tela inicial' })).not.toBeInTheDocument();
  });

  it('abre o modal de instruções para iOS Safari, alterna abas e fecha com Escape', async () => {
    const user = userEvent.setup();
    stubMatchMedia(false);
    Object.defineProperty(navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      configurable: true,
    });

    render(<InstallAppButton />);
    await user.click(screen.getByRole('button', { name: 'Criar atalho na tela inicial' }));

    expect(screen.getByRole('dialog', { name: 'Criar atalho na tela inicial' })).toBeVisible();
    expect(screen.getByText('No iPhone ou iPad (Safari)')).toBeVisible();
    expect(screen.getByText(/Adicionar à Tela de Início/)).toBeVisible();

    await user.click(screen.getByRole('tab', { name: 'Computador' }));
    expect(screen.getByText('No Chrome ou Edge (Windows, Mac e Linux)')).toBeVisible();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('PWA assets e configuração de Hosting', () => {
  const publicDir = resolve(process.cwd(), 'public');
  const rootDir = resolve(process.cwd(), '..');

  it('mantém manifest.webmanifest válido e todos os ícones e arquivos referenciados presentes', () => {
    const manifestPath = resolve(publicDir, 'manifest.webmanifest');
    expect(existsSync(manifestPath)).toBe(true);

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf-8')) as {
      id: string;
      name: string;
      short_name: string;
      start_url: string;
      display: string;
      icons: Array<{ src: string; sizes: string; purpose?: string }>;
      shortcuts: Array<{ name: string; url: string; icons?: Array<{ src: string }> }>;
    };

    expect(manifest.id).toBe('/');
    expect(manifest.name).toBe('Cadastro Prontuário Social');
    expect(manifest.short_name).toBe('Cadastro PCSS');
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');

    const sizes = manifest.icons.map((icon) => `${icon.sizes}:${icon.purpose ?? 'any'}`);
    expect(sizes).toEqual(
      expect.arrayContaining(['192x192:any', '512x512:any', '192x192:maskable', '512x512:maskable']),
    );

    for (const icon of manifest.icons) {
      expect(existsSync(resolve(publicDir, icon.src.replace(/^\//, '')))).toBe(true);
    }
    for (const shortcut of manifest.shortcuts) {
      for (const icon of shortcut.icons ?? []) {
        expect(existsSync(resolve(publicDir, icon.src.replace(/^\//, '')))).toBe(true);
      }
    }

    for (const requiredFile of ['sw.js', 'offline.html', 'icons/icon.svg', 'icons/apple-touch-icon.png', 'icons/favicon-32.png']) {
      expect(existsSync(resolve(publicDir, requiredFile))).toBe(true);
    }
  });

  it('configura headers no-cache para /sw.js e /manifest.webmanifest após a regra immutable em todos os sites', () => {
    const firebaseConfig = JSON.parse(readFileSync(resolve(rootDir, 'firebase.json'), 'utf-8')) as {
      hosting: Array<{
        target: string;
        headers: Array<{ source: string; headers: Array<{ key: string; value: string }> }>;
      }>;
    };

    expect(firebaseConfig.hosting.length).toBeGreaterThanOrEqual(2);
    for (const site of firebaseConfig.hosting) {
      const immutableIndex = site.headers.findIndex((rule) =>
        rule.headers.some((h) => h.key === 'Cache-Control' && h.value.includes('immutable')),
      );
      const swIndex = site.headers.findIndex((rule) => rule.source === '/sw.js');
      const manifestIndex = site.headers.findIndex((rule) => rule.source === '/manifest.webmanifest');

      expect(swIndex).toBeGreaterThan(immutableIndex);
      expect(manifestIndex).toBeGreaterThan(immutableIndex);

      const swCache = site.headers[swIndex].headers.find((h) => h.key === 'Cache-Control')?.value;
      expect(swCache).toContain('no-cache');

      const manifestContentType = site.headers[manifestIndex].headers.find((h) => h.key === 'Content-Type')?.value;
      expect(manifestContentType).toContain('application/manifest+json');
    }
  });
});
