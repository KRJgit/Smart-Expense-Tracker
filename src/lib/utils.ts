import Decimal from 'decimal.js';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { getCurrencyConfig } from '@/config/currencies';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(
  amount: string | number | Decimal,
  currencyCode = 'INR',
  locale?: string
): string {
  const config = getCurrencyConfig(currencyCode);
  const numericValue = new Decimal(amount || 0).toDecimalPlaces(config.decimals).toNumber();
  const effectiveLocale = locale || config.defaultLocale;

  return new Intl.NumberFormat(effectiveLocale, {
    style: 'currency',
    currency: config.code,
    minimumFractionDigits: config.decimals,
    maximumFractionDigits: config.decimals,
  }).format(numericValue);
}

export function formatCompactCurrency(
  amount: string | number | Decimal,
  currencyCode = 'INR',
  locale?: string
): string {
  const config = getCurrencyConfig(currencyCode);
  const numericValue = new Decimal(amount || 0).toNumber();
  const effectiveLocale = locale || config.defaultLocale;

  return new Intl.NumberFormat(effectiveLocale, {
    style: 'currency',
    currency: config.code,
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(numericValue);
}

export function formatDate(dateInput: string | Date, locale = 'en-IN'): string {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function generateIdempotencyKey(prefix = 'op'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function maskAccountNumber(raw?: string | null): string {
  if (!raw) return '';
  const clean = raw.replace(/\s+/g, '');
  if (clean.length <= 4) return `•••• ${clean}`;
  return `•••• ${clean.slice(-4)}`;
}
