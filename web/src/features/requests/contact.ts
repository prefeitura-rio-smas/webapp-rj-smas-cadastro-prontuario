const VALID_DDDS = new Set([
  '11', '12', '13', '14', '15', '16', '17', '18', '19',
  '21', '22', '24', '27', '28',
  '31', '32', '33', '34', '35', '37', '38',
  '41', '42', '43', '44', '45', '46', '47', '48', '49',
  '51', '53', '54', '55',
  '61', '62', '63', '64', '65', '66', '67', '68', '69',
  '71', '73', '74', '75', '77', '79',
  '81', '82', '83', '84', '85', '86', '87', '88', '89',
  '91', '92', '93', '94', '95', '96', '97', '98', '99',
]);

export function isValidEmail(value: string): boolean {
  const email = value.trim();
  if (!email || email.length > 254 || /\s/.test(email)) return false;

  const parts = email.split('@');
  if (parts.length !== 2) return false;

  const [local, domain] = parts;
  if (!local || !domain || local.length > 64) return false;
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) return false;
  if (!/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;

  const labels = domain.split('.');
  if (labels.length < 2) return false;
  if (labels.some((label) => !label || label.length > 63 || !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(label))) {
    return false;
  }

  return /^[a-zA-Z]{2,}$/.test(labels[labels.length - 1]);
}

export function phoneDigits(value: string, { allowBareCountryCode = false } = {}) {
  const digits = value.replace(/\D/g, '');
  const hasBareCountryCode = allowBareCountryCode && digits.startsWith('55') && (digits.length === 12 || digits.length === 13);
  return value.trimStart().startsWith('+55') || hasBareCountryCode ? digits.slice(2) : digits;
}

export function isValidPhone(value: string): boolean {
  if (!/^\+?[0-9\s().-]+$/.test(value.trim())) return false;
  return isValidNationalPhone(phoneDigits(value, { allowBareCountryCode: true }));
}

export function isValidNationalPhone(digits: string): boolean {
  if (!/^[0-9]{10,11}$/.test(digits)) return false;

  const ddd = digits.slice(0, 2);
  if (!VALID_DDDS.has(ddd)) return false;

  const subscriber = digits.slice(2);
  if (/^([0-9])\1+$/.test(digits) || /^([0-9])\1+$/.test(subscriber)) return false;

  if (digits.length === 11) return subscriber.startsWith('9');
  return /^[2-5]/.test(subscriber);
}
