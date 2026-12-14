import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { cancelOneTap, initializeGoogleSignIn, isOneTapConfigured, renderGoogleButton, signOutGoogle } from '@/features/auth/one-tap';
import { ApiError, apiFetch } from '@/lib/api-client';
import type { Me } from '@/types/api';

const STORAGE_KEY = 'cadastro.session';
const ALLOWED_EMAIL_DOMAIN = 'prefeitura.rio';

type Session = { token: string; email: string; expiresAt: number };
type AuthUser = { email: string };
type GoogleSignInOptions = { autoSelect?: boolean; panel?: boolean; signal?: AbortSignal };

type AuthContextValue = {
  user: AuthUser | null;
  token: string | null;
  me: Me | null;
  isLoading: boolean;
  error: string | null;
  canSignIn: boolean;
  isGoogleConfigured: boolean;
  oneTapFallback: boolean;
  rejectedEmail: string | null;
  promptGoogle: (button?: HTMLElement | null, options?: GoogleSignInOptions) => Promise<void>;
  exchangeWorkspaceTicket: (ticket: string) => Promise<void>;
  loginWithEmail: (email: string) => Promise<void>;
  loginWithPassword: (email: string, password: string) => Promise<void>;
  clearRejection: () => void;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as Session;
    if (!session.token || session.expiresAt <= Date.now()) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

function emailFromCredential(credential: string): string {
  try {
    const base64 = credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = JSON.parse(atob(padded)) as { email?: string };
    return json.email ?? '';
  } catch {
    return '';
  }
}

type SessionResponse = { token: string; expires_in: number; email: string };

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(loadSession);
  const [error, setError] = useState<string | null>(null);
  const [rejectedEmail, setRejectedEmail] = useState<string | null>(null);
  const [exchanging, setExchanging] = useState(false);
  const [oneTapFallback, setOneTapFallback] = useState(false);

  const token = session?.token ?? null;

  const clearSession = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setSession(null);
    queryClient.removeQueries({ queryKey: ['me'] });
  }, [queryClient]);

  const exchangeCredential = useCallback(async (credential: string, panel: boolean) => {
    setExchanging(true);
    setError(null);
    try {
      const response = await apiFetch<SessionResponse>(panel ? '/auth/google/painel' : '/auth/google', {
        method: 'POST',
        body: { credential },
      });
      const next: Session = {
        token: response.token,
        email: response.email,
        expiresAt: Date.now() + response.expires_in * 1000,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setRejectedEmail(null);
      setOneTapFallback(false);
      setSession(next);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403) {
        if (panel) {
          setError(cause.detail === 'dominio nao autorizado'
            ? 'Use sua conta Google institucional @prefeitura.rio.'
            : 'Esta conta não tem acesso ao painel. Peça autorização ao Master.');
          return;
        }
        if (cause.detail === 'dominio nao autorizado') {
          signOutGoogle();
          setRejectedEmail(emailFromCredential(credential));
          return;
        }
      }
      setError(cause instanceof Error ? cause.message : 'Falha ao entrar.');
    } finally {
      setExchanging(false);
    }
  }, []);

  const { data: me = null, isLoading: meLoading, error: meError } = useQuery({
    queryKey: ['me', token],
    queryFn: () => apiFetch<Me>('/me', { token }),
    enabled: Boolean(token),
    staleTime: 60_000,
    retry: false,
  });

  useEffect(() => {
    if (meError instanceof ApiError && (meError.status === 401 || meError.status === 403)) clearSession();
  }, [meError, clearSession]);

  const exchangeWorkspaceTicket = useCallback(async (ticket: string) => {
    setExchanging(true);
    setError(null);
    try {
      const response = await apiFetch<SessionResponse>('/auth/workspace-ticket', {
        method: 'POST',
        body: { ticket },
      });
      const next: Session = {
        token: response.token,
        email: response.email,
        expiresAt: Date.now() + response.expires_in * 1000,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setRejectedEmail(null);
      setOneTapFallback(false);
      setSession(next);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403 && cause.detail === 'dominio nao autorizado') {
        setRejectedEmail('');
        return;
      }
      setError(cause instanceof Error ? cause.message : 'Falha ao validar sua conta.');
    } finally {
      setExchanging(false);
    }
  }, []);

  const loginWithEmail = useCallback(async (raw: string) => {
    const email = raw.trim().toLowerCase();
    setError(null);
    if (!email.endsWith(`@${ALLOWED_EMAIL_DOMAIN}`) || email.split('@').length !== 2 || email.startsWith('@')) {
      setRejectedEmail(email);
      return;
    }
    setExchanging(true);
    try {
      const response = await apiFetch<SessionResponse>('/auth/email', { method: 'POST', body: { email } });
      const next: Session = {
        token: response.token,
        email: response.email,
        expiresAt: Date.now() + response.expires_in * 1000,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setRejectedEmail(null);
      setSession(next);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 403 && cause.detail === 'dominio nao autorizado') {
        setRejectedEmail(email);
      } else {
        setError(cause instanceof Error ? cause.message : 'Falha ao entrar.');
      }
    } finally {
      setExchanging(false);
    }
  }, []);

  const loginWithPassword = useCallback(async (rawEmail: string, password: string) => {
    const email = rawEmail.trim().toLowerCase();
    setError(null);
    setRejectedEmail(null);
    setExchanging(true);
    try {
      const response = await apiFetch<SessionResponse>('/auth/password', {
        method: 'POST',
        body: { email, password },
      });
      const next: Session = {
        token: response.token,
        email: response.email,
        expiresAt: Date.now() + response.expires_in * 1000,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setSession(next);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'E-mail ou senha inválidos.');
    } finally {
      setExchanging(false);
    }
  }, []);

  const clearRejection = useCallback(() => {
    setRejectedEmail(null);
    setError(null);
  }, []);

  const promptGoogle = useCallback(async (button?: HTMLElement | null, options?: GoogleSignInOptions) => {
    if (!isOneTapConfigured) {
      setError('O login institucional ainda não está configurado neste ambiente.');
      return;
    }
    const panel = options?.panel ?? false;
    if (!panel) setOneTapFallback(false);
    try {
      const google = await initializeGoogleSignIn(
        (credential) => void exchangeCredential(credential, panel),
        {
          oneTap: !panel,
          autoSelect: options?.autoSelect ?? (rejectedEmail === null),
          signal: options?.signal,
          onFallback: () => setOneTapFallback(true),
        },
      );
      if (button && !options?.signal?.aborted) renderGoogleButton(google, button);
    } catch (cause) {
      if (options?.signal?.aborted) return;
      if (!panel) setOneTapFallback(true);
      setError(cause instanceof Error ? cause.message : 'Falha ao carregar o login do Google.');
    }
  }, [exchangeCredential, rejectedEmail]);

  const signOut = useCallback(async () => {
    const current = token;
    clearSession();
    setError(null);
    cancelOneTap();
    signOutGoogle();
    if (current) {
      try {
        await apiFetch('/auth/logout', { method: 'POST', token: current });
      } catch {
        // a sessão local já foi removida
      }
    }
    const target = window.location.pathname.startsWith('/cadastro') ? '/cadastro' : '/painel';
    window.location.assign(target);
  }, [token, clearSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session ? { email: session.email } : null,
      token,
      me,
      isLoading: exchanging || (Boolean(token) && meLoading),
      error: error ?? (meError && !(meError instanceof ApiError && meError.status < 500 && meError.status >= 400)
        ? 'Não foi possível verificar seu perfil.' : null),
      canSignIn: true,
      isGoogleConfigured: isOneTapConfigured,
      oneTapFallback,
      rejectedEmail,
      promptGoogle,
      exchangeWorkspaceTicket,
      loginWithEmail,
      loginWithPassword,
      clearRejection,
      signOut,
    }),
    [session, token, me, exchanging, meLoading, error, meError, oneTapFallback, rejectedEmail, promptGoogle, exchangeWorkspaceTicket, loginWithEmail, loginWithPassword, clearRejection, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return context;
}
