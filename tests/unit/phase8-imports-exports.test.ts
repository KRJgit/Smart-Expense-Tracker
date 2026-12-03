// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  generateTransactionsCsv,
  generateTransactionsPdf,
  generateTransactionsXlsx,
} from '@/lib/exports/generator';
import {
  extractUpiDetails,
  normalizeAndDetectDuplicates,
  parseFlexibleAmount,
  parseFlexibleDate,
  parseStatementFile,
} from '@/lib/imports/parser';
import type { Transaction } from '@/types/domain';

describe('Phase 8 Statement Imports & Document Exports', () => {
  it('parses Indian DD/MM/YYYY dates and formatted INR amounts', () => {
    expect(parseFlexibleDate('03/12/2026')).toBe('2026-12-03');
    expect(parseFlexibleDate('2026-12-03')).toBe('2026-12-03');
    expect(parseFlexibleAmount('₹1,25,000.50')?.toString()).toBe('125000.5');
    expect(parseFlexibleAmount('(450.25)')?.toString()).toBe('-450.25');
  });

  it('extracts UPI merchant names from Indian bank narrations', () => {
    const upi = extractUpiDetails('UPI/DR/432198765432/SWIGGY/HDFC/swiggy@icici');
    expect(upi.isUpi).toBe(true);
    expect(upi.merchant).toBe('SWIGGY');
  });

  it('parses CSV statements and flags potential duplicate transactions', async () => {
    const csv = [
      'Date,Narration,Debit,Credit',
      '03/12/2026,UPI/DR/123456/SWIGGY/HDFC/swiggy@icici,450.00,',
      '03/12/2026,Salary Credit,,145000.00',
    ].join('\n');

    const buffer = new TextEncoder().encode(csv).buffer;
    const parsed = await parseStatementFile({ fileName: 'hdfc.csv', buffer });
    expect(parsed.rows).toHaveLength(2);

    const existing: Transaction[] = [
      {
        id: 'existing-1',
        workspaceId: 'w1',
        accountId: 'a1',
        type: 'expense',
        amount: '450.00',
        currency: 'INR',
        baseAmount: '450.00',
        baseCurrency: 'INR',
        exchangeRate: '1',
        transactionDate: '2026-12-03',
        merchant: 'SWIGGY',
        description: 'UPI/DR/123456/SWIGGY/HDFC/swiggy@icici',
        categoryId: null,
        subcategoryId: null,
        paymentMethod: 'upi',
        tags: [],
        notes: null,
        status: 'posted',
        isReimbursable: false,
        linkedTransactionId: null,
        transferGroupId: null,
        recurrenceId: null,
        idempotencyKey: null,
        splits: [],
        createdBy: 'u1',
        createdAt: '',
        updatedAt: '',
      },
    ];

    const normalized = normalizeAndDetectDuplicates({
      rows: parsed.rows,
      mapping: {
        dateColumn: 'Date',
        descriptionColumn: 'Narration',
        debitColumn: 'Debit',
        creditColumn: 'Credit',
      },
      defaultCurrency: 'INR',
      existingTransactions: existing,
    });

    expect(normalized[0]?.duplicateCandidateId).toBe('existing-1');
    expect(normalized[1]?.type).toBe('income');
    expect(normalized[1]?.duplicateCandidateId).toBeNull();
  });

  it('generates real CSV, XLSX, and PDF exports', async () => {
    const sample: Transaction[] = [
      {
        id: 't1',
        workspaceId: 'w1',
        accountId: 'a1',
        accountName: 'HDFC Savings',
        type: 'expense',
        amount: '1200.00',
        currency: 'INR',
        baseAmount: '1200.00',
        baseCurrency: 'INR',
        exchangeRate: '1',
        transactionDate: '2026-12-03',
        merchant: 'BigBasket',
        description: 'Groceries',
        categoryId: null,
        categoryName: 'Food and groceries',
        subcategoryId: null,
        paymentMethod: 'upi',
        tags: [],
        notes: null,
        status: 'posted',
        isReimbursable: false,
        linkedTransactionId: null,
        transferGroupId: null,
        recurrenceId: null,
        idempotencyKey: null,
        splits: [],
        createdBy: 'u1',
        createdAt: '',
        updatedAt: '',
      },
    ];

    const meta = {
      workspaceName: 'Personal',
      currency: 'INR',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      generatedAt: '2026-12-03T12:00:00Z',
    };

    const csv = generateTransactionsCsv(sample, meta);
    expect(csv).toContain('BigBasket');
    expect(csv).toContain('Workspace: Personal');

    const xlsx = await generateTransactionsXlsx(sample, meta);
    expect(xlsx.byteLength).toBeGreaterThan(500);

    const pdf = generateTransactionsPdf(sample, meta);
    expect(pdf.byteLength).toBeGreaterThan(500);
  });
});
