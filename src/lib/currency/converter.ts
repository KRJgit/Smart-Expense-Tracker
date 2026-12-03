import Decimal from 'decimal.js';
import { getServerEnv } from '@/config/env';

Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export interface ConversionResult {
  originalAmount: string;
  originalCurrency: string;
  convertedAmount: string;
  targetCurrency: string;
  rate: string;
  rateDate: string;
  provider: string;
}

export function convertCurrencyExact(params: {
  amount: string | number;
  fromCurrency: string;
  toCurrency: string;
  exchangeRate: string | number;
  rateDate?: string;
  provider?: string;
}): ConversionResult {
  const from = params.fromCurrency.toUpperCase();
  const to = params.toCurrency.toUpperCase();
  const original = new Decimal(params.amount || 0).toDecimalPlaces(4);
  const rate = from === to ? new Decimal(1) : new Decimal(params.exchangeRate);

  if (rate.lte(0)) {
    throw new Error('Exchange rate must be positive.');
  }

  const converted = original.times(rate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  return {
    originalAmount: original.toFixed(4),
    originalCurrency: from,
    convertedAmount: converted.toFixed(4),
    targetCurrency: to,
    rate: rate.toFixed(8),
    rateDate: params.rateDate ?? new Date().toISOString().slice(0, 10),
    provider: params.provider ?? (from === to ? 'identity' : 'manual'),
  };
}

export async function fetchExchangeRate(
  fromCurrency: string,
  toCurrency: string
): Promise<{ rate: string; rateDate: string; provider: string } | null> {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) {
    return { rate: '1.00000000', rateDate: new Date().toISOString().slice(0, 10), provider: 'identity' };
  }

  const env = getServerEnv();
  const provider = env.EXCHANGE_RATE_PROVIDER || 'frankfurter';

  try {
    if (provider === 'frankfurter') {
      const res = await fetch(
        `https://api.frankfurter.app/latest?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        { next: { revalidate: 3600 } }
      );
      if (!res.ok) return null;
      const json = (await res.json()) as { date?: string; rates?: Record<string, number> };
      const rateVal = json.rates?.[to];
      if (!rateVal) return null;
      return {
        rate: new Decimal(rateVal).toFixed(8),
        rateDate: json.date ?? new Date().toISOString().slice(0, 10),
        provider: 'frankfurter',
      };
    }

    if (provider === 'exchangerate-api' && env.EXCHANGE_RATE_API_KEY) {
      const res = await fetch(
        `https://v6.exchangerate-api.com/v6/${env.EXCHANGE_RATE_API_KEY}/pair/${encodeURIComponent(from)}/${encodeURIComponent(to)}`
      );
      if (!res.ok) return null;
      const json = (await res.json()) as { conversion_rate?: number };
      if (!json.conversion_rate) return null;
      return {
        rate: new Decimal(json.conversion_rate).toFixed(8),
        rateDate: new Date().toISOString().slice(0, 10),
        provider: 'exchangerate-api',
      };
    }

    return null;
  } catch {
    return null;
  }
}
