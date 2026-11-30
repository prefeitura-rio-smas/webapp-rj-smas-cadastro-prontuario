import { getApp, getApps, initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

import { env } from '@/config/env';

const app = getApps().length > 0 ? getApp() : initializeApp(env.firebase);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

googleProvider.setCustomParameters({
  hd: 'prefeitura.rio',
  prompt: 'select_account',
});

export const ALLOWED_EMAIL_DOMAIN = 'prefeitura.rio';

export function isAllowedEmail(email: string | null | undefined): boolean {
  return Boolean(email && email.toLowerCase().endsWith(`@${ALLOWED_EMAIL_DOMAIN}`));
}
