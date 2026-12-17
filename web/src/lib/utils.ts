import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

const dateTimeFormatters = {
  short: new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }),
  medium: new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium' }),
};

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function normalizeSearch(value: string): string {
  return value.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu, '');
}

export function formatDateTime(value: string, timeStyle: 'short' | 'medium' = 'short'): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value.split('-').reverse().join('/');
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : dateTimeFormatters[timeStyle].format(parsed);
}

export function parsePositiveIntParam(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined;
}
