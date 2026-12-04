import { expect, it } from 'vitest';

import { isValidEmail, isValidNationalPhone, isValidPhone, phoneDigits } from './contact';

it('valida formatos de e-mail', () => {
  expect(isValidEmail('maria@example.com')).toBe(true);
  expect(isValidEmail('nome.sobrenome@prefeitura.rio')).toBe(true);
  expect(isValidEmail('user+tag@sub.dominio.gov.br')).toBe(true);

  expect(isValidEmail('')).toBe(false);
  expect(isValidEmail('sem-arroba.com')).toBe(false);
  expect(isValidEmail('user@localhost')).toBe(false);
  expect(isValidEmail('user@dominio.c')).toBe(false);
  expect(isValidEmail('user name@example.com')).toBe(false);
  expect(isValidEmail('user..name@example.com')).toBe(false);
  expect(isValidEmail('.user@example.com')).toBe(false);
  expect(isValidEmail('user.@example.com')).toBe(false);
  expect(isValidEmail('user@-dominio.com')).toBe(false);
});

it('normaliza telefones colados sem descartar dígitos excedentes nem confundir DDD 55 com DDI', () => {
  expect(phoneDigits('+55 (21) 2976-1234')).toBe('2129761234');
  expect(phoneDigits('+55 (21) 98765-4321')).toBe('21987654321');
  expect(phoneDigits('+55 (21) 98765-4321 0')).toBe('219876543210');
  expect(phoneDigits('+55 2976-1234')).toBe('29761234');
  expect(phoneDigits('559876543210')).toBe('559876543210');
  expect(isValidNationalPhone('559876543210')).toBe(false);
  expect(isValidNationalPhone('55987654321')).toBe(true);
});

it('valida telefones brasileiros com e sem formatação', () => {
  expect(isValidPhone('21900000000')).toBe(true);
  expect(isValidPhone('(21) 98765-4321')).toBe(true);
  expect(isValidPhone('+55 (21) 98765-4321')).toBe(true);
  expect(isValidPhone('5521987654321')).toBe(true);
  expect(isValidPhone('(21) 2976-1234')).toBe(true);
  expect(isValidPhone('1133334444')).toBe(true);

  expect(isValidPhone('')).toBe(false);
  expect(isValidPhone('12345')).toBe(false);
  expect(isValidPhone('00987654321')).toBe(false);
  expect(isValidPhone('20987654321')).toBe(false);
  expect(isValidPhone('21887654321')).toBe(false);
  expect(isValidPhone('2198765432')).toBe(false);
  expect(isValidPhone('21999999999')).toBe(false);
  expect(isValidPhone('2133333333')).toBe(false);
  expect(isValidPhone('(21) 98765-abcd')).toBe(false);
});
