import { Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';

type ThemePreference = 'light' | 'dark';

declare global {
  interface Window {
    smasAppearance?: {
      getPreference: () => ThemePreference;
      setPreference: (value: ThemePreference) => void;
      subscribe: (listener: () => void) => () => void;
    };
  }
}

function subscribe(listener: () => void) {
  return window.smasAppearance?.subscribe(listener) ?? (() => {});
}

function getPreference(): ThemePreference {
  return window.smasAppearance?.getPreference() ?? 'light';
}

export function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, getPreference) === 'dark';

  return (
    <button type="button" className="theme-toggle" role="switch" aria-label="Modo escuro"
      aria-checked={dark} onClick={() => window.smasAppearance?.setPreference(dark ? 'light' : 'dark')}>
      <Sun aria-hidden="true" />
      <Moon aria-hidden="true" />
    </button>
  );
}
