import { useQueryClient } from '@tanstack/react-query';
import { Check, Circle, ShieldAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { InstitutionalLogo } from '@/components/institutional-logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/features/auth/auth-provider';
import { evaluatePasswordStrength } from '@/features/auth/password-strength';
import { apiFetch } from '@/lib/api-client';

export function PasswordStrengthChecklist({ password }: { password: string }) {
  const { rules } = evaluatePasswordStrength(password);
  return (
    <ul className="space-y-1 rounded-lg border border-line bg-surface-muted p-3 text-xs">
      {rules.map((rule) => (
        <li key={rule.key} className={`flex items-center gap-2 ${rule.ok ? 'font-medium text-success' : 'text-muted'}`}>
          {rule.ok
            ? <Check className="size-3.5 shrink-0" aria-hidden="true" />
            : <Circle className="size-3.5 shrink-0 opacity-50" aria-hidden="true" />}
          {rule.label}
        </li>
      ))}
    </ul>
  );
}

export function ForcePasswordChangeScreen() {
  const { user, token, signOut } = useAuth();
  const queryClient = useQueryClient();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { isStrong } = evaluatePasswordStrength(newPassword);
  const passwordsMatch = Boolean(confirmPassword) && newPassword === confirmPassword;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!currentPassword) {
      setError('Informe sua senha temporária (6 primeiros dígitos do CPF).');
      return;
    }
    if (!isStrong) {
      setError('A nova senha precisa atender a todos os critérios de segurança.');
      return;
    }
    if (!passwordsMatch) {
      setError('A confirmação de senha não confere.');
      return;
    }
    setSaving(true);
    try {
      await apiFetch<void>('/auth/change-password', {
        token,
        method: 'POST',
        body: { current_password: currentPassword, new_password: newPassword },
      });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Não foi possível salvar a nova senha.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="service-entry">
      <div className="service-entry-layout">
        <header className="service-hero service-entry-hero">
          <div className="service-hero-pattern" aria-hidden="true" />
          <InstitutionalLogo onBlue className="w-56 max-w-full sm:w-72" />
          <h1>Primeiro acesso</h1>
          <p className="service-hero-copy text-sm sm:text-base">
            Por segurança, substitua sua senha temporária por uma senha forte antes de acessar o painel.
          </p>
        </header>
        <section className="service-entry-panel space-y-4" aria-labelledby="criar-senha-forte">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-1 size-5 shrink-0 text-brand" aria-hidden="true" />
            <div>
              <h2 id="criar-senha-forte" className="text-xl font-bold tracking-tight text-brand">
                Crie sua senha forte
              </h2>
              {user && <p className="text-xs text-muted">{user.email}</p>}
            </div>
          </div>

          <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3.5" noValidate>
            {error && (
              <p role="alert" className="rounded-lg bg-error-soft p-3 text-sm text-error">
                {error}
              </p>
            )}
            <div className="space-y-1">
              <Label htmlFor="first-current-password">Senha temporária (6 primeiros dígitos do CPF)</Label>
              <Input
                id="first-current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="first-new-password">Nova senha forte</Label>
              <Input
                id="first-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />
            </div>
            <PasswordStrengthChecklist password={newPassword} />
            <div className="space-y-1">
              <Label htmlFor="first-confirm-password">Confirmar nova senha</Label>
              <Input
                id="first-confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
              />
              {confirmPassword.length > 0 && !passwordsMatch && (
                <p className="text-xs text-error">As senhas não conferem.</p>
              )}
            </div>
            <div className="flex flex-col gap-2 pt-1">
              <Button type="submit" className="w-full" disabled={saving || !currentPassword || !isStrong || !passwordsMatch}>
                {saving ? 'Salvando…' : 'Salvar senha e continuar'}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => void signOut()}>
                Sair e trocar de conta
              </Button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
