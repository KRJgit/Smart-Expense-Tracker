'use client';

import * as React from 'react';
import { create } from 'zustand';
import {
  DEMO_ACCOUNTS,
  DEMO_BUDGETS,
  DEMO_CATEGORIES,
  DEMO_DEBTS,
  DEMO_INVESTMENTS,
  DEMO_SAVINGS_GOALS,
  DEMO_SUBSCRIPTIONS,
  DEMO_TRANSACTIONS,
  DEMO_WORKSPACES,
} from '@/lib/demo/sandbox-data';
import {
  calculateBudgetMetrics,
  calculateCashFlowSummary,
  calculateCategoryBreakdown,
  calculateNetWorth,
  computeBalanceDelta,
} from '@/lib/financial/ledger';
import { getOfflineDb } from '@/lib/offline/db';
import { enqueueOfflineOperation, processSyncQueue } from '@/lib/offline/sync-engine';
import { generateIdempotencyKey } from '@/lib/utils';
import { useAppStore } from '@/stores/app-store';
import type {
  Account,
  Budget,
  Category,
  DebtRecord,
  InvestmentHolding,
  SavingsGoal,
  SubscriptionItem,
  Transaction,
  Workspace,
} from '@/types/domain';

interface DemoSandboxStore {
  workspaces: Workspace[];
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  debts: DebtRecord[];
  subscriptions: SubscriptionItem[];
  investments: InvestmentHolding[];
  addDemoTransaction: (txn: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt'>) => void;
  deleteDemoTransaction: (id: string) => void;
  addDemoTransfer: (params: {
    workspaceId: string;
    fromAccountId: string;
    toAccountId: string;
    amount: string;
    currency: string;
    date: string;
    description: string;
  }) => void;
  addDemoAccount: (acc: Omit<Account, 'id' | 'createdAt' | 'updatedAt'>) => void;
  addDemoBudget: (b: Omit<Budget, 'id' | 'spentAmount' | 'remainingAmount' | 'utilizationPercent'>) => void;
  addDemoGoal: (g: Omit<SavingsGoal, 'id' | 'progressPercent' | 'suggestedMonthlyContribution'>) => void;
  contributeDemoGoal: (goalId: string, amount: string) => void;
  addDemoDebt: (d: Omit<DebtRecord, 'id'>) => void;
  addDemoSubscription: (s: Omit<SubscriptionItem, 'id'>) => void;
  addDemoInvestment: (h: Omit<InvestmentHolding, 'id'>) => void;
}

export const useDemoSandboxStore = create<DemoSandboxStore>((set) => ({
  workspaces: DEMO_WORKSPACES,
  accounts: DEMO_ACCOUNTS,
  categories: DEMO_CATEGORIES,
  transactions: DEMO_TRANSACTIONS,
  budgets: DEMO_BUDGETS,
  savingsGoals: DEMO_SAVINGS_GOALS,
  debts: DEMO_DEBTS,
  subscriptions: DEMO_SUBSCRIPTIONS,
  investments: DEMO_INVESTMENTS,

  addDemoTransaction: (txn) =>
    set((state) => {
      const id = generateIdempotencyKey('demo_txn');
      const now = new Date().toISOString();
      const created: Transaction = { ...txn, id, createdAt: now, updatedAt: now };
      const delta = computeBalanceDelta(txn.type, txn.amount).toNumber();
      const accounts = state.accounts.map((a) =>
        a.id === txn.accountId
          ? { ...a, currentBalance: (Number(a.currentBalance) + delta).toFixed(2) }
          : a
      );
      return { transactions: [created, ...state.transactions], accounts };
    }),

  deleteDemoTransaction: (id) =>
    set((state) => {
      const existing = state.transactions.find((t) => t.id === id);
      if (!existing) return state;
      const reversal = computeBalanceDelta(existing.type, existing.amount).negated().toNumber();
      return {
        transactions: state.transactions.filter((t) => t.id !== id),
        accounts: state.accounts.map((a) =>
          a.id === existing.accountId
            ? { ...a, currentBalance: (Number(a.currentBalance) + reversal).toFixed(2) }
            : a
        ),
      };
    }),

  addDemoTransfer: ({ workspaceId, fromAccountId, toAccountId, amount, currency, date, description }) =>
    set((state) => {
      const num = Number(amount);
      const groupId = generateIdempotencyKey('trf');
      const now = new Date().toISOString();
      const fromAcc = state.accounts.find((a) => a.id === fromAccountId);
      const toAcc = state.accounts.find((a) => a.id === toAccountId);
      const outTxn: Transaction = {
        id: generateIdempotencyKey('demo_out'),
        workspaceId,
        accountId: fromAccountId,
        accountName: fromAcc?.name,
        type: 'transfer',
        amount,
        currency,
        baseAmount: amount,
        baseCurrency: currency,
        exchangeRate: '1',
        transactionDate: date,
        merchant: `Transfer to ${toAcc?.name ?? 'Account'}`,
        description,
        categoryId: null,
        subcategoryId: null,
        paymentMethod: 'transfer',
        tags: [],
        notes: null,
        status: 'posted',
        isReimbursable: false,
        linkedTransactionId: null,
        transferGroupId: groupId,
        recurrenceId: null,
        idempotencyKey: null,
        splits: [],
        createdBy: 'demo-user',
        createdAt: now,
        updatedAt: now,
      };
      return {
        transactions: [outTxn, ...state.transactions],
        accounts: state.accounts.map((a) => {
          if (a.id === fromAccountId)
            return { ...a, currentBalance: (Number(a.currentBalance) - num).toFixed(2) };
          if (a.id === toAccountId)
            return { ...a, currentBalance: (Number(a.currentBalance) + num).toFixed(2) };
          return a;
        }),
      };
    }),

  addDemoAccount: (acc) =>
    set((state) => {
      const now = new Date().toISOString();
      return {
        accounts: [
          ...state.accounts,
          { ...acc, id: generateIdempotencyKey('demo_acc'), createdAt: now, updatedAt: now },
        ],
      };
    }),

  addDemoBudget: (b) =>
    set((state) => ({
      budgets: [
        ...state.budgets,
        {
          ...b,
          id: generateIdempotencyKey('demo_bdg'),
          spentAmount: '0.00',
          remainingAmount: b.amountLimit,
          utilizationPercent: 0,
        },
      ],
    })),

  addDemoGoal: (g) =>
    set((state) => ({
      savingsGoals: [
        ...state.savingsGoals,
        {
          ...g,
          id: generateIdempotencyKey('demo_goal'),
          progressPercent: 0,
          suggestedMonthlyContribution: null,
        },
      ],
    })),

  contributeDemoGoal: (goalId, amount) =>
    set((state) => ({
      savingsGoals: state.savingsGoals.map((g) => {
        if (g.id !== goalId) return g;
        const nextAmt = Number(g.currentAmount) + Number(amount);
        const pct = Math.min(100, Number(((nextAmt / Number(g.targetAmount)) * 100).toFixed(1)));
        return {
          ...g,
          currentAmount: nextAmt.toFixed(2),
          progressPercent: pct,
          status: pct >= 100 ? 'completed' : g.status,
        };
      }),
    })),

  addDemoDebt: (d) =>
    set((state) => ({
      debts: [{ ...d, id: generateIdempotencyKey('demo_debt') }, ...state.debts],
    })),

  addDemoSubscription: (s) =>
    set((state) => ({
      subscriptions: [{ ...s, id: generateIdempotencyKey('demo_sub') }, ...state.subscriptions],
    })),

  addDemoInvestment: (h) =>
    set((state) => ({
      investments: [{ ...h, id: generateIdempotencyKey('demo_inv') }, ...state.investments],
    })),
}));

export function useWorkspaceBootstrap() {
  const {
    activeWorkspaceId,
    setActiveWorkspace,
    isDemoMode,
    isOnline,
    setPendingSyncCount,
  } = useAppStore();
  const demo = useDemoSandboxStore();
  const [workspaces, setWorkspaces] = React.useState<Workspace[]>([]);
  const [loading, setLoading] = React.useState(true);

  const refreshWorkspaces = React.useCallback(async () => {
    if (isDemoMode) {
      setWorkspaces(demo.workspaces);
      if (!activeWorkspaceId && demo.workspaces[0]) {
        const w = demo.workspaces[0];
        setActiveWorkspace(w.id, w.name, w.context, w.baseCurrency);
      }
      setLoading(false);
      return;
    }

    try {
      const res = await fetch('/api/workspaces');
      if (res.ok) {
        const json = (await res.json()) as { data?: Workspace[] };
        const list = json.data ?? [];
        setWorkspaces(list);
        if (list[0] && (!activeWorkspaceId || !list.some((w) => w.id === activeWorkspaceId))) {
          setActiveWorkspace(list[0].id, list[0].name, list[0].context, list[0].baseCurrency);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [activeWorkspaceId, demo.workspaces, isDemoMode, setActiveWorkspace]);

  React.useEffect(() => {
    let active = true;
    const run = async () => {
      await Promise.resolve();
      if (active) await refreshWorkspaces();
    };
    void run();
    return () => {
      active = false;
    };
  }, [refreshWorkspaces]);

  React.useEffect(() => {
    if (!isDemoMode && isOnline && activeWorkspaceId) {
      processSyncQueue(activeWorkspaceId).then(async () => {
        const db = getOfflineDb();
        if (db) {
          const count = await db.syncOperations
            .where('status')
            .anyOf(['pending', 'failed', 'conflict'])
            .count();
          setPendingSyncCount(count);
        }
      });
    }
  }, [activeWorkspaceId, isDemoMode, isOnline, setPendingSyncCount]);

  return { workspaces, loading, refreshWorkspaces };
}

export function useDemoComputedAnalytics(workspaceId: string) {
  const demo = useDemoSandboxStore();
  return React.useMemo(() => {
    const txns = demo.transactions.filter((t) => t.workspaceId === workspaceId);
    const accs = demo.accounts.filter((a) => a.workspaceId === workspaceId);
    const debts = demo.debts.filter((d) => d.workspaceId === workspaceId);
    const investments = demo.investments.filter((h) => h.workspaceId === workspaceId);
    const categoryLookup: Record<string, string> = {};
    for (const c of demo.categories) categoryLookup[c.id] = c.name;

    const cashFlow = calculateCashFlowSummary(txns);
    const categories = calculateCategoryBreakdown(txns, categoryLookup);
    const netWorth = calculateNetWorth({ accounts: accs, debts, investments });
    const budgets = demo.budgets
      .filter((b) => b.workspaceId === workspaceId)
      .map((b) => ({
        ...b,
        ...calculateBudgetMetrics({
          limit: b.amountLimit,
          startDate: b.startDate,
          endDate: b.endDate,
          categoryIds: b.categoryId ? [b.categoryId] : [],
          alertThresholds: b.alertThresholds,
          transactions: txns,
        }),
      }));

    return { cashFlow, categories, netWorth, budgets, transactions: txns, accounts: accs };
  }, [demo, workspaceId]);
}

export { enqueueOfflineOperation };
