import { useQuery, useQueryClient } from '@tanstack/react-query';
import { onIdTokenChanged, signInWithPopup, signOut as firebaseSignOut, type User } from 'firebase/auth';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { auth, googleProvider, isAllowedEmail } from '@/lib/firebase';
import { apiFetch } from '@/lib/api-client';
import type { Me } from '@/types/api';

type AuthContextValue = {
  user: User | null;
  token: string | null;
  me: Me | null;
  isLoading: boolean;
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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (nextUser) => {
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
    });

    return unsubscribe;
  }, []);

  const { data: me = null, isLoading: meLoading } = useQuery({
    queryKey: ['me', token],
    queryFn: () => apiFetch<Me>('/me', { token }),
    enabled: Boolean(token),
    staleTime: 60_000,
    retry: false,
  });

  const signIn = useCallback(async () => {
    setError(null);
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      if (!isAllowedEmail(credential.user.email)) {
        await firebaseSignOut(auth);
        setError('Use sua conta @prefeitura.rio.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Falha ao entrar.');
    }
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    queryClient.removeQueries({ queryKey: ['me'] });
    setError(null);
  }, [queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      me,
      isLoading: initializing || (Boolean(token) && meLoading),
      error,
      signIn,
      signOut,
    }),
    [user, token, me, initializing, meLoading, error, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return context;
}
