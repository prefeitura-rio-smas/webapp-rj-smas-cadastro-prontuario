import { resolveAppMode } from '@/config/app-mode';

export const env = {
  apiUrl: (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, ''),
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '',
  appMode: resolveAppMode(import.meta.env.MODE),
  // Endereço público do site de cadastro (usado como link a partir do painel admin).
  cadastroUrl: (import.meta.env.VITE_CADASTRO_URL ?? '').replace(/\/$/, ''),
} as const;
