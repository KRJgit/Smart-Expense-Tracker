import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { detectUnusualSpending, suggestCategoryFromContext } from '@/lib/ai/tools';
import { clearOfflineUserData, getOfflineDb } from '@/lib/offline/db';
import { computeBackoffDelayMs, enqueueOfflineOperation } from '@/lib/offline/sync-engine';
import type { Transaction } from '@/types/domain';

describe('Phase 9 & 10 AI Intelligence and Offline Sync', () => {
  it('categorizes merchants deterministically and respects user correction feedback', () => {
    const categories = [
      { id: 'c-food', name: 'Food and groceries', kind: 'expense' },
      { id: 'c-biz', name: 'Business expenses', kind: 'expense' },
    ];

    const auto = suggestCategoryFromContext({
      merchant: 'Swiggy Instamart',
      description: 'UPI order',
      categories,
    });
    expect(auto.categoryId).toBe('c-food');

    const overridden = suggestCategoryFromContext({
      merchant: 'Swiggy Corporate Lunch',
      description: 'Client meeting',
      categories,
      feedbackRules: [{ merchant_pattern: 'Swiggy Corporate', corrected_category_id: 'c-biz' }],
    });
    expect(overridden.categoryId).toBe('c-biz');
    expect(overridden.confidence).toBe('high');
  });

  it('detects statistical spending anomalies', () => {
    const baseTxns: Transaction[] = [1, 2, 3, 4, 5, 6].map((n) => ({
      id: `t-${n}`,
      workspaceId: 'w1',
      accountId: 'a1',
      type: 'expense',
      amount: n === 6 ? '25000' : '500',
      currency: 'INR',
      baseAmount: n === 6 ? '25000' : '500',
      baseCurrency: 'INR',
      exchangeRate: '1',
      transactionDate: '2026-12-03',
      merchant: n === 6 ? 'Electronics Store' : 'Cafe',
      description: 'Purchase',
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
    }));

    const findings = detectUnusualSpending(baseTxns);
    expect(findings.length).toBeGreaterThanOrEqual(1);
    expect(findings[0]?.title).toContain('Electronics Store');
  });

  it('queues offline operations in IndexedDB, computes exponential backoff, and wipes on logout', async () => {
    expect(computeBackoffDelayMs(0)).toBe(1500);
    expect(computeBackoffDelayMs(3)).toBe(12000);

    await enqueueOfflineOperation({
      userId: 'u1',
      workspaceId: 'w1',
      localRecordId: 'local-1',
      entityType: 'transaction',
      action: 'create',
      payload: { amount: '500', description: 'Offline coffee' },
    });

    const db = getOfflineDb();
    expect(db).not.toBeNull();
    const countBefore = await db!.syncOperations.count();
    expect(countBefore).toBe(1);

    await clearOfflineUserData();
    const countAfter = await db!.syncOperations.count();
    expect(countAfter).toBe(0);
  });
});
