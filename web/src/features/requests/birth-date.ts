export function formatBirthDate(value: string) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : value;
}

export function formatBirthDateInput(value: string) {
  const digits = formatBirthDate(value).replace(/\D/g, '');
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/');
}

export function parseBirthDate(value: string, today = new Date()) {
  const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!parts) return null;

  const [, day, month, year] = parts;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  if (Number(year) < 1900 || date > today || date.getFullYear() !== Number(year)
    || date.getMonth() !== Number(month) - 1 || date.getDate() !== Number(day)) {
    return null;
  }
  return `${year}-${month}-${day}`;
}
