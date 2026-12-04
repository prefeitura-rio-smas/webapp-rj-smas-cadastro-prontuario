import { useSyncExternalStore } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

export type InstallPlatform = 'ios-safari' | 'macos-safari' | 'android-manual' | 'desktop-manual';

type PwaInstallSnapshot = {
  isInstalled: boolean;
  canNativeInstall: boolean;
  platform: InstallPlatform;
};

type NavigatorWithStandalone = Navigator & { standalone?: boolean };

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installed = false;
let initialized = false;
const listeners = new Set<() => void>();

let cachedSnapshot: PwaInstallSnapshot | null = null;

export function detectInstallPlatform(): InstallPlatform {
  if (typeof navigator === 'undefined') return 'desktop-manual';
  const ua = navigator.userAgent;
  const isTouchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || isTouchMac) return 'ios-safari';
  if (/Android/i.test(ua)) return 'android-manual';
  const isMac = /Macintosh|Mac OS X/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/i.test(ua);
  if (isMac && isSafari) return 'macos-safari';
  return 'desktop-manual';
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const matchesMode = (query: string) =>
    typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
  const iosStandalone = Boolean((navigator as NavigatorWithStandalone).standalone);
  return (
    matchesMode('(display-mode: standalone)') ||
    matchesMode('(display-mode: window-controls-overlay)') ||
    iosStandalone
  );
}

function emitChange() {
  cachedSnapshot = null;
  for (const listener of listeners) listener();
}

function handleBeforeInstallPrompt(event: Event) {
  event.preventDefault();
  deferredPrompt = event as BeforeInstallPromptEvent;
  emitChange();
}

function handleAppInstalled() {
  installed = true;
  deferredPrompt = null;
  emitChange();
}

function handleDisplayModeChange() {
  if (isRunningStandalone()) {
    installed = true;
    deferredPrompt = null;
  }
  emitChange();
}

function ensureInitialized() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;
  installed = isRunningStandalone();
  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);
  if (typeof window.matchMedia === 'function') {
    const media = window.matchMedia('(display-mode: standalone)');
    media.addEventListener?.('change', handleDisplayModeChange);
  }
}

function subscribe(listener: () => void) {
  ensureInitialized();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): PwaInstallSnapshot {
  ensureInitialized();
  const isInstalled = installed || isRunningStandalone();
  const canNativeInstall = !isInstalled && deferredPrompt !== null;
  const platform = detectInstallPlatform();
  if (
    cachedSnapshot &&
    cachedSnapshot.isInstalled === isInstalled &&
    cachedSnapshot.canNativeInstall === canNativeInstall &&
    cachedSnapshot.platform === platform
  ) {
    return cachedSnapshot;
  }
  cachedSnapshot = { isInstalled, canNativeInstall, platform };
  return cachedSnapshot;
}

export async function triggerNativeInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  if (!deferredPrompt) return 'unavailable';
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  emitChange();
  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      installed = true;
      emitChange();
    }
    return outcome;
  } catch {
    return 'unavailable';
  }
}

export function usePwaInstall() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    ...snapshot,
    promptInstall: triggerNativeInstall,
  };
}

export function resetPwaInstallStoreForTests() {
  if (initialized && typeof window !== 'undefined') {
    window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.removeEventListener('appinstalled', handleAppInstalled);
  }
  deferredPrompt = null;
  installed = false;
  initialized = false;
  cachedSnapshot = null;
  listeners.clear();
}

// Captura o evento beforeinstallprompt o mais cedo possível no carregamento da página.
if (typeof window !== 'undefined') {
  ensureInitialized();
}
