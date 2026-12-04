export function cpfDigits(value: string) {
  return value.replace(/\D/g, '');
}

export function isValidCpf(value: string): boolean {
  if (!/^(?:[0-9]{11}|[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2})$/.test(value)) {
    return false;
  }

  const digits = cpfDigits(value);
  if (/^([0-9])\1{10}$/.test(digits)) return false;

  function checkDigit(length: number) {
    const sum = Array.from(digits.slice(0, length), Number).reduce(
      (total, digit, index) => total + digit * (length + 1 - index),
      0,
    );
    return ((sum * 10) % 11) % 10;
  }

  return checkDigit(9) === Number(digits[9]) && checkDigit(10) === Number(digits[10]);
}
