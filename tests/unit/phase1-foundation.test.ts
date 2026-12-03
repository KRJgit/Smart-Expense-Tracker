import { describe, expect, it } from 'vitest';
import { CURRENCY_LIST, getCurrencyConfig } from '@/config/currencies';
import { formatCurrency, maskAccountNumber, generateIdempotencyKey } from '@/lib/utils';

describe('Phase 1 Foundation Utilities', () => {
  it('supports INR as a first-class currency with en-IN grouping', () => {
    const inr = getCurrencyConfig('INR');
    expect(inr.symbol).toBe('₹');
    expect(inr.decimals).toBe(2);
    const formatted = formatCurrency('125000.50', 'INR', 'en-IN');
    expect(formatted).toContain('1,25,000.50');
    expect(formatted).toContain('₹');
  });

  it('supports major international currencies including zero-decimal JPY', () => {
    expect(CURRENCY_LIST.length).toBeGreaterThanOrEqual(8);
    const jpy = formatCurrency('4500', 'JPY', 'ja-JP');
    expect(jpy).toContain('4,500');
    expect(jpy).not.toContain('.00');
  });

  it('masks account numbers safely', () => {
    expect(maskAccountNumber('123456789012')).toBe('•••• 9012');
    expect(maskAccountNumber('')).toBe('');
  });

  it('generates unique idempotency keys', () => {
    const a = generateIdempotencyKey('txn');
    const b = generateIdempotencyKey('txn');
    expect(a.startsWith('txn_')).toBe(true);
    expect(a).not.toBe(b);
  });
});
