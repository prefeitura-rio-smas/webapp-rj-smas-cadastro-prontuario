import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/features/auth/auth-provider';

export function EmailEntry({ autoFocus = false }: { autoFocus?: boolean }) {
  const { loginWithEmail, isLoading, error } = useAuth();
  const [email, setEmail] = useState('');

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (email.trim()) void loginWithEmail(email);
  };

  return (
    <form onSubmit={onSubmit} className="w-full space-y-3 text-left" noValidate>
      <Label htmlFor="email-institucional">Seu e-mail institucional</Label>
      <Input
        id="email-institucional"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoFocus={autoFocus}
        placeholder="nome.sobrenome@prefeitura.rio"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <Button type="submit" className="w-full" disabled={isLoading || !email.trim()}>Continuar</Button>
    </form>
  );
}
