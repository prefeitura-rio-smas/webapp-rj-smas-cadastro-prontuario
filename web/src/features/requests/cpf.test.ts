import { expect, it } from 'vitest';

import { isValidCpf } from './cpf';

it('confere os dígitos verificadores com e sem pontuação', () => {
  expect(isValidCpf('52998224725')).toBe(true);
  expect(isValidCpf('529.982.247-25')).toBe(true);
  expect(isValidCpf('52998224726')).toBe(false);
  expect(isValidCpf('00000000000')).toBe(false);
  expect(isValidCpf('5299822472')).toBe(false);
  expect(isValidCpf('abc52998224725')).toBe(false);
});
