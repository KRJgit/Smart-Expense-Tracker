import { describe, expect, it } from 'vitest';
import { convertCurrencyExact } from '@/lib/currency/converter';
import {
  calculateBudgetMetrics,
  calculateCashFlowSummary,
  calculateCategoryBreakdown,
  calculateNetWorth,
  computeBalanceDelta,
  splitDebtRepayment,
  validateTransactionSplits,
} from '@/lib/financial/ledger';
import type { Account, DebtRecord, InvestmentHolding, Transaction } from '@/types/domain';

function makeTxn(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'txn-1',
    workspaceId: 'ws-1',
    accountId: 'acc-1',
    type: 'expense',
    amount: '1000.00',
    currency: 'INR',
    baseAmount: '1000.00',
    baseCurrency: 'INR',
    exchangeRate: '1',
    transactionDate: '2026-12-01',
    merchant: 'Test Merchant',
    description: 'Test',
    categoryId: 'cat-food',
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
    createdBy: 'user-1',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}

describe('Phase 3 Financial Integrity Engine', () => {
  it('excludes transfers and credit card payments from income and expense totals', () => {
    const txns: Transaction[] = [
      makeTxn({ id: '1', type: 'income', amount: '50000', baseAmount: '50000', categoryId: 'cat-sal' }),
      makeTxn({ id: '2', type: 'expense', amount: '12000', baseAmount: '12000', categoryId: 'cat-food' }),
      makeTxn({ id: '3', type: 'transfer', amount: '20000', baseAmount: '20000', categoryId: null }),
      makeTxn({ id: '4', type: 'debt_repaid', amount: '5000', baseAmount: '5000', categoryId: null }),
    ];

    const summary = calculateCashFlowSummary(txns);
    expect(summary.totalIncome).toBe('50000.00');
    expect(summary.grossExpenses).toBe('12000.00');
    expect(summary.netExpenses).toBe('12000.00');
    expect(summary.netCashFlow).toBe('38000.00');
  });

  it('tracks gross vs net expenses accurately when refunds occur', () => {
    const txns: Transaction[] = [
      makeTxn({ id: '1', type: 'expense', amount: '5000', baseAmount: '5000', categoryId: 'cat-shop' }),
      makeTxn({
        id: '2',
        type: 'refund',
        amount: '1500',
        baseAmount: '1500',
        categoryId: 'cat-shop',
        linkedTransactionId: '1',
      }),
    ];

    const summary = calculateCashFlowSummary(txns);
    expect(summary.grossExpenses).toBe('5000.00');
    expect(summary.totalRefunds).toBe('1500.00');
    expect(summary.netExpenses).toBe('3500.00');

    const breakdown = calculateCategoryBreakdown(txns, { 'cat-shop': 'Shopping' });
    expect(breakdown).toHaveLength(1);
    expect(breakdown[0]?.amount).toBe('3500.00');
  });

  it('validates split transaction totals strictly to 4 decimal places', () => {
    const valid = validateTransactionSplits('5000', [
      { categoryId: 'c1', amount: '2000' },
      { categoryId: 'c2', amount: '1000' },
      { categoryId: 'c3', amount: '2000' },
    ]);
    expect(valid.valid).toBe(true);

    const invalid = validateTransactionSplits('5000', [
      { categoryId: 'c1', amount: '2000' },
      { categoryId: 'c2', amount: '2999.99' },
    ]);
    expect(invalid.valid).toBe(false);
    expect(invalid.error).toContain('must equal');
  });

  it('allocates split transactions across categories in breakdowns and budgets', () => {
    const txns: Transaction[] = [
      makeTxn({
        id: 'split-1',
        amount: '5000',
        baseAmount: '5000',
        categoryId: null,
        splits: [
          { id: 's1', transactionId: 'split-1', categoryId: 'cat-groceries', amount: '2000', notes: null },
          { id: 's2', transactionId: 'split-1', categoryId: 'cat-home', amount: '1000', notes: null },
          { id: 's3', transactionId: 'split-1', categoryId: 'cat-personal', amount: '2000', notes: null },
        ],
      }),
    ];

    const breakdown = calculateCategoryBreakdown(txns, {
      'cat-groceries': 'Groceries',
      'cat-home': 'Household',
      'cat-personal': 'Personal',
    });
    expect(breakdown.map((b) => [b.categoryName, b.amount])).toEqual([
      ['Groceries', '2000.00'],
      ['Personal', '2000.00'],
      ['Household', '1000.00'],
    ]);

    const budget = calculateBudgetMetrics({
      limit: '4000',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      categoryIds: ['cat-groceries'],
      alertThresholds: [50, 75, 90, 100],
      transactions: txns,
    });
    expect(budget.spentAmount).toBe('2000.00');
    expect(budget.remainingAmount).toBe('2000.00');
    expect(budget.utilizationPercent).toBe(50);
    expect(budget.triggeredThresholds).toEqual([50]);
  });

  it('preserves original currency values during exact decimal conversion', () => {
    const converted = convertCurrencyExact({
      amount: '100.25',
      fromCurrency: 'USD',
      toCurrency: 'INR',
      exchangeRate: '84.50',
    });
    expect(converted.originalAmount).toBe('100.2500');
    expect(converted.originalCurrency).toBe('USD');
    expect(converted.convertedAmount).toBe('8471.1250');
    expect(converted.targetCurrency).toBe('INR');
  });

  it('calculates net worth across liquid accounts, investments, receivables, and liabilities', () => {
    const accounts: Account[] = [
      {
        id: 'a1',
        workspaceId: 'w1',
        name: 'Bank',
        accountType: 'savings',
        institution: null,
        currency: 'INR',
        openingBalance: '100000',
        currentBalance: '120000',
        maskedReference: null,
        isArchived: false,
        notes: null,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: 'a2',
        workspaceId: 'w1',
        name: 'Credit Card',
        accountType: 'credit_card',
        institution: null,
        currency: 'INR',
        openingBalance: '0',
        currentBalance: '-15000',
        maskedReference: null,
        isArchived: false,
        notes: null,
        createdAt: '',
        updatedAt: '',
      },
    ];
    const debts: DebtRecord[] = [
      {
        id: 'd1',
        workspaceId: 'w1',
        direction: 'owed_to_me',
        counterparty: 'Friend',
        principalAmount: '10000',
        outstandingPrincipal: '5000',
        interestRateAnnual: '0',
        currency: 'INR',
        dueDate: null,
        status: 'partially_paid',
        notes: null,
      },
      {
        id: 'd2',
        workspaceId: 'w1',
        direction: 'owed_by_me',
        counterparty: 'Auto Loan',
        principalAmount: '50000',
        outstandingPrincipal: '30000',
        interestRateAnnual: '9',
        currency: 'INR',
        dueDate: null,
        status: 'active',
        notes: null,
      },
    ];
    const investments: InvestmentHolding[] = [
      {
        id: 'i1',
        workspaceId: 'w1',
        accountId: null,
        assetName: 'Nifty 50 ETF',
        symbol: 'NIFTYBEES',
        assetType: 'etf',
        units: '100',
        averageBuyPrice: '200',
        currentPrice: '250',
        currency: 'INR',
        valuationSource: 'user_entered',
        lastValuedAt: '',
      },
    ];

    const nw = calculateNetWorth({ accounts, debts, investments });
    expect(nw.totalAssets).toBe('150000.00'); // 120000 + 25000 + 5000
    expect(nw.totalLiabilities).toBe('45000.00'); // 15000 + 30000
    expect(nw.netWorth).toBe('105000.00');
  });

  it('separates principal and interest on debt repayments', () => {
    const split = splitDebtRepayment({
      outstandingPrincipal: '100000',
      annualInterestRatePercent: '12',
      daysElapsed: 30,
      paymentAmount: '5000',
    });
    expect(Number(split.interestPortion)).toBeCloseTo(986.3, 1);
    expect(Number(split.principalPortion)).toBeCloseTo(4013.7, 1);
    expect(Number(split.remainingPrincipal)).toBeCloseTo(95986.3, 1);
  });

  it('computes signed balance deltas accurately', () => {
    expect(computeBalanceDelta('income', '500').toString()).toBe('500');
    expect(computeBalanceDelta('expense', '500').toString()).toBe('-500');
    expect(computeBalanceDelta('refund', '200').toString()).toBe('200');
    expect(computeBalanceDelta('transfer', '1000').toString()).toBe('0');
  });
});
