import { env } from '@/config/env';

type CredentialResponse = { credential?: string };

type PromptMomentNotification = {
  isNotDisplayed?: () => boolean;
  isSkippedMoment?: () => boolean;
  isDismissedMoment?: () => boolean;
};

type GoogleId = {
  initialize: (config: Record<string, unknown>) => void;
  prompt: (momentListener?: (notification: PromptMomentNotification) => void) => void;
  cancel: () => void;
  renderButton: (element: HTMLElement, options: Record<string, unknown>) => void;
  disableAutoSelect: () => void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

const SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
let scriptPromise: Promise<GoogleId> | null = null;

export const isOneTapConfigured = Boolean(env.googleClientId);

function loadGsi(): Promise<GoogleId> {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise<GoogleId>((resolve, reject) => {
    if (window.google?.accounts.id) return resolve(window.google.accounts.id);
    const script = document.createElement('script');
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => (window.google?.accounts.id ? resolve(window.google.accounts.id) : reject(new Error('gsi indisponível')));
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error('Não foi possível carregar o login do Google.'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export async function initializeGoogleSignIn(
  onCredential: (idToken: string) => void,
  options: { autoSelect?: boolean; oneTap: boolean; signal?: AbortSignal; onFallback?: () => void },
): Promise<GoogleId> {
  const id = await loadGsi();
  if (options.signal?.aborted) return id;
  id.initialize({
    client_id: env.googleClientId,
    auto_select: options.oneTap && (options.autoSelect ?? true),
    cancel_on_tap_outside: false,
    use_fedcm_for_prompt: true,
    itp_support: true,
    callback: (response: CredentialResponse) => {
      if (response.credential && !options.signal?.aborted) onCredential(response.credential);
    },
  });
  if (options.oneTap) {
    id.prompt((notification) => {
      if (!options.signal?.aborted && (
        notification?.isNotDisplayed?.() ||
        notification?.isSkippedMoment?.() ||
        notification?.isDismissedMoment?.()
      )) {
        options.onFallback?.();
      }
    });
  }
  return id;
}

export function renderGoogleButton(id: GoogleId, element: HTMLElement) {
  element.replaceChildren();
  id.renderButton(element, {
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    locale: 'pt-BR',
  });
}

export function cancelOneTap() {
  window.google?.accounts.id.cancel();
}

export function signOutGoogle() {
  window.google?.accounts.id.disableAutoSelect();
}
