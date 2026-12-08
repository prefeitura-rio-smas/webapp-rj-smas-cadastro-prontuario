export function evaluatePasswordStrength(password: string) {
  const rules = [
    { key: 'length', label: 'Pelo menos 8 caracteres', ok: password.length >= 8 },
    { key: 'upper', label: 'Uma letra maiúscula (A–Z)', ok: /[A-Z]/.test(password) },
    { key: 'lower', label: 'Uma letra minúscula (a–z)', ok: /[a-z]/.test(password) },
    { key: 'digit', label: 'Um número (0–9)', ok: /[0-9]/.test(password) },
    { key: 'special', label: 'Um caractere especial (!@#$%…)', ok: /[^A-Za-z0-9]/.test(password) },
  ];
  return { rules, isStrong: rules.every((rule) => rule.ok) };
}
