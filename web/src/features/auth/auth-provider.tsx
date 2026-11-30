import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  browserLocalPersistence,
  getRedirectResult,
  onIdTokenChanged,
  setPersistence,
  signInWithRedirect,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { auth, googleProvider, isAllowedEmail } from '@/lib/firebase';
import { apiFetch } from '@/lib/api-client';
import type { Me } from '@/types/api';

const REDIRECT_FLAG = 'cadastro.auth.redirecting';

type AuthContextValue = {
  user: User | null;
  token: string | null;
  me: Me | null;
  isLoading: boolean;
  redirecting: boolean;
  error: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [redirecting, setRedirecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attemptedRef = useRef(false);

  const startRedirect = useCallback(async () => {
    attemptedRef.current = true;
    setRedirecting(true);
    sessionStorage.setItem(REDIRECT_FLAG, '1');
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (cause) {
      sessionStorage.removeItem(REDIRECT_FLAG);
      setRedirecting(false);
      setError(cause instanceof Error ? cause.message : 'Falha ao entrar.');
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    const wasRedirecting = sessionStorage.getItem(REDIRECT_FLAG) === '1';

    (async () => {
      try {
        await setPersistence(auth, browserLocalPersistence);
      } catch {
        // segue com a persistência padrão
      }

      let redirectUser: User | null = null;
      try {
        const result = await getRedirectResult(auth);
        redirectUser = result?.user ?? null;
        if (redirectUser && !isAllowedEmail(redirectUser.email)) {
          await firebaseSignOut(auth);
          redirectUser = null;
          if (!cancelled) setError('Use sua conta @prefeitura.rio.');
        }
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Falha ao entrar.');
        }
      }

      if (cancelled) return;

      if (redirectUser) {
        sessionStorage.removeItem(REDIRECT_FLAG);
      } else if (wasRedirecting) {
        sessionStorage.removeItem(REDIRECT_FLAG);
        attemptedRef.current = true;
        if (!cancelled) {
          setError((previous) => previous ?? 'Não foi possível concluir o login. Tente novamente.');
        }
      }

      unsubscribe = onIdTokenChanged(auth, async (nextUser) => {
        if (nextUser && !isAllowedEmail(nextUser.email)) {
          await firebaseSignOut(auth);
          setUser(null);
          setToken(null);
          setError('Use sua conta @prefeitura.rio.');
          setInitializing(false);
          return;
        }

        setUser(nextUser);
        setToken(nextUser ? await nextUser.getIdToken() : null);
        setInitializing(false);

        if (nextUser) {
          sessionStorage.removeItem(REDIRECT_FLAG);
          attemptedRef.current = true;
          setRedirecting(false);
          setError(null);
          return;
        }

        if (!attemptedRef.current && !wasRedirecting) {
          await startRedirect();
        }
      });
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [startRedirect]);

  const { data: me = null, isLoading: meLoading } = useQuery({
    queryKey: ['me', token],
    queryFn: () => apiFetch<Me>('/me', { token }),
    enabled: Boolean(token),
    staleTime: 60_000,
    retry: false,
  });

  const signIn = useCallback(async () => {
    setError(null);
    await startRedirect();
  }, [startRedirect]);

  const signOut = useCallback(async () => {
    queryClient.removeQueries({ queryKey: ['me'] });
    setError(null);
    await firebaseSignOut(auth);
    setRedirecting(true);
    sessionStorage.setItem(REDIRECT_FLAG, '1');
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (cause) {
      sessionStorage.removeItem(REDIRECT_FLAG);
      setRedirecting(false);
      setError(cause instanceof Error ? cause.message : 'Falha ao trocar de conta.');
    }
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      me,
      isLoading: initializing || redirecting || (Boolean(token) && meLoading),
      redirecting,
      error,
      signIn,
      signOut,
    }),
    [user, token, me, initializing, redirecting, meLoading, error, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return context;
}
