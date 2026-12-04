import { expect, it } from 'vitest';

import { formatBirthDate, formatBirthDateInput, parseBirthDate } from './birth-date';

it('formata datas brasileiras durante a digitação e lê registros ISO ou já formatados', () => {
  expect(formatBirthDateInput('290')).toBe('29/0');
  expect(formatBirthDateInput('29022000')).toBe('29/02/2000');
  expect(formatBirthDateInput('2000-02-29')).toBe('29/02/2000');
  expect(formatBirthDate('2000-02-29')).toBe('29/02/2000');
  expect(formatBirthDate('29/02/2000')).toBe('29/02/2000');
});

it('valida o calendário e o intervalo permitido para nascimento', () => {
  const today = new Date(2026, 11, 4);
  expect(parseBirthDate('29/02/2000', today)).toBe('2000-02-29');
  expect(parseBirthDate('01/01/1900', today)).toBe('1900-01-01');
  expect(parseBirthDate('04/12/2026', today)).toBe('2026-12-04');
  for (const invalid of ['31/04/2000', '29/02/1900', '29/02/2025', '01/13/2000', '31/12/1899', '05/12/2026', '01/01/20']) {
    expect(parseBirthDate(invalid, today)).toBeNull();
  }
});
