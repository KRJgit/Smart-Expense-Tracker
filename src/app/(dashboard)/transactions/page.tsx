'use client';

import * as React from 'react';
import {
  ArrowLeftRight,
  Download,
  Plus,
  Search,
  Split,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { toast } from 'sonner';
import { CURRENCY_LIST } from '@/config/currencies';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useDemoSandboxStore } from '@/hooks/use-workspace-data';
import { validateTransactionSplits } from '@/lib/financial/ledger';
import { getOfflineDb } from '@/lib/offline/db';
import { enqueueOfflineOperation } from '@/lib/offline/sync-engine';
import { formatCurrency, formatDate, generateIdempotencyKey } from '@/lib/utils';
import { useAppStore } from '@/stores/app-store';
import type { Account, Category, Transaction, TransactionType } from '@/types/domain';

export default function TransactionsPage() {
  const { activeWorkspaceId, displayCurrency, isDemoMode, isOnline, setPendingSyncCount } =
    useAppStore();
  const demo = useDemoSandboxStore();

  const [transactions, setTransactions] = React.useState<Transaction[]>([]);
  const [accounts, setAccounts] = React.useState<Account[]>([]);
  const [categories, setCategories] = React.useState<Category[]>([]);
  const [loading, setLoading] = React.useState(false);

  // Filters
  const [search, setSearch] = React.useState('');
  const [typeFilter, setTypeFilter] = React.useState<string>('all');
  const [accountFilter, setAccountFilter] = React.useState<string>('all');
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());

  // New transaction modal
  const [open, setOpen] = React.useState(false);
  const [txnType, setTxnType] = React.useState<TransactionType>('expense');
  const [accountId, setAccountId] = React.useState('');
  const [amount, setAmount] = React.useState('');
  const [currency, setCurrency] = React.useState(displayCurrency || 'INR');
  const [txnDate, setTxnDate] = React.useState(new Date().toISOString().slice(0, 10));
  const [merchant, setMerchant] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [categoryId, setCategoryId] = React.useState('');
  const [paymentMethod, setPaymentMethod] = React.useState('upi');
  const [notes, setNotes] = React.useState('');
  const [isReimbursable, setIsReimbursable] = React.useState(false);
  const [useSplits, setUseSplits] = React.useState(false);
  const [splits, setSplits] = React.useState<Array<{ categoryId: string; amount: string }>>([
    { categoryId: '', amount: '' },
    { categoryId: '', amount: '' },
  ]);

  const fetchLedger = React.useCallback(async () => {
    if (!activeWorkspaceId) return;
    if (isDemoMode) {
      setTransactions(demo.transactions.filter((t) => t.workspaceId === activeWorkspaceId));
      setAccounts(demo.accounts.filter((a) => a.workspaceId === activeWorkspaceId));
      setCategories(demo.categories);
      return;
    }

    setLoading(true);
    try {
      const [txnRes, accRes, catRes] = await Promise.all([
        fetch(`/api/transactions?workspaceId=${encodeURIComponent(activeWorkspaceId)}&pageSize=100`),
        fetch(`/api/accounts?workspaceId=${encodeURIComponent(activeWorkspaceId)}`),
        fetch(`/api/categories?workspaceId=${encodeURIComponent(activeWorkspaceId)}`),
      ]);

      if (txnRes.ok) {
        const j = (await txnRes.json()) as { data?: Array<Record<string, unknown>> };
        const mapped: Transaction[] = (j.data ?? []).map((r) => ({
          id: String(r.id),
          workspaceId: String(r.workspace_id),
          accountId: String(r.account_id),
          accountName: (r.accounts as { name?: string } | null)?.name,
          type: r.type as TransactionType,
          amount: String(r.amount),
          currency: String(r.currency),
          baseAmount: String(r.base_amount),
          baseCurrency: String(r.base_currency),
          exchangeRate: String(r.exchange_rate),
          transactionDate: String(r.transaction_date),
          merchant: r.merchant ? String(r.merchant) : null,
          description: String(r.description ?? ''),
          categoryId: r.category_id ? String(r.category_id) : null,
          categoryName: (r.categories as { name?: string } | null)?.name,
          subcategoryId: null,
          paymentMethod: r.payment_method ? String(r.payment_method) : null,
          tags: [],
          notes: r.notes ? String(r.notes) : null,
          status: r.status as Transaction['status'],
          isReimbursable: Boolean(r.is_reimbursable),
          linkedTransactionId: r.linked_transaction_id ? String(r.linked_transaction_id) : null,
          transferGroupId: r.transfer_group_id ? String(r.transfer_group_id) : null,
          recurrenceId: null,
          idempotencyKey: null,
          splits: [],
          createdBy: String(r.created_by ?? ''),
          createdAt: String(r.created_at),
          updatedAt: String(r.updated_at),
        }));
        setTransactions(mapped);
        const db = getOfflineDb();
        if (db) await db.transactions.bulkPut(mapped);
      }

      if (accRes.ok) {
        const aJson = (await accRes.json()) as { data?: Account[] };
        setAccounts(aJson.data ?? []);
      }
      if (catRes.ok) {
        const cJson = (await catRes.json()) as { data?: Category[] };
        setCategories(cJson.data ?? []);
      }
    } catch {
      const db = getOfflineDb();
      if (db) {
        const cached = await db.transactions
          .where('workspaceId')
          .equals(activeWorkspaceId)
          .reverse()
          .toArray();
        setTransactions(cached);
      }
    } finally {
      setLoading(false);
    }
  }, [activeWorkspaceId, demo.accounts, demo.categories, demo.transactions, isDemoMode]);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchLedger();
    });
    return () => {
      active = false;
    };
  }, [fetchLedger]);

  const effectiveAccountId = accountId || accounts[0]?.id || '';

  const filtered = React.useMemo(() => {
    return transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (accountFilter !== 'all' && t.accountId !== accountFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const hit =
          (t.merchant ?? '').toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          (t.categoryName ?? '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [accountFilter, search, transactions, typeFilter]);

  async function handleCreateTransaction(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId || !effectiveAccountId) {
      toast.error('Select an account first.');
      return;
    }

    const activeSplits = useSplits ? splits.filter((s) => s.categoryId && s.amount) : [];
    if (useSplits) {
      const check = validateTransactionSplits(amount, activeSplits);
      if (!check.valid) {
        toast.error(check.error ?? 'Split totals must match parent amount.');
        return;
      }
    }

    const idempotencyKey = generateIdempotencyKey('txn');
    const selectedAccount = accounts.find((a) => a.id === effectiveAccountId);
    const selectedCategory = categories.find((c) => c.id === categoryId);

    if (isDemoMode) {
      demo.addDemoTransaction({
        workspaceId: activeWorkspaceId,
        accountId: effectiveAccountId,
        accountName: selectedAccount?.name,
        type: txnType,
        amount,
        currency,
        baseAmount: amount,
        baseCurrency: displayCurrency,
        exchangeRate: '1',
        transactionDate: txnDate,
        merchant: merchant || null,
        description,
        categoryId: useSplits ? null : categoryId || null,
        categoryName: useSplits ? `Split (${activeSplits.length})` : selectedCategory?.name,
        subcategoryId: null,
        paymentMethod,
        tags: [],
        notes: notes || null,
        status: 'posted',
        isReimbursable,
        linkedTransactionId: null,
        transferGroupId: null,
        recurrenceId: null,
        idempotencyKey,
        splits: activeSplits.map((s, idx) => ({
          id: `sp_${idx}`,
          transactionId: '',
          categoryId: s.categoryId,
          categoryName: categories.find((c) => c.id === s.categoryId)?.name,
          amount: s.amount,
          notes: null,
        })),
        createdBy: 'demo-user',
      });
      toast.success('Transaction added to Demo Sandbox');
      setOpen(false);
      return;
    }

    if (!isOnline) {
      const localId = generateIdempotencyKey('local_txn');
      const localTxn: Transaction = {
        id: localId,
        workspaceId: activeWorkspaceId,
        accountId: effectiveAccountId,
        accountName: selectedAccount?.name,
        type: txnType,
        amount,
        currency,
        baseAmount: amount,
        baseCurrency: displayCurrency,
        exchangeRate: '1',
        transactionDate: txnDate,
        merchant: merchant || null,
        description,
        categoryId: categoryId || null,
        categoryName: selectedCategory?.name,
        subcategoryId: null,
        paymentMethod,
        tags: [],
        notes: notes || null,
        status: 'pending',
        isReimbursable,
        linkedTransactionId: null,
        transferGroupId: null,
        recurrenceId: null,
        idempotencyKey,
        splits: [],
        createdBy: 'offline',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        syncStatus: 'pending',
      };

      const db = getOfflineDb();
      if (db) await db.transactions.put(localTxn);
      await enqueueOfflineOperation({
        userId: 'offline-user',
        workspaceId: activeWorkspaceId,
        localRecordId: localId,
        entityType: 'transaction',
        action: 'create',
        payload: {
          accountId: effectiveAccountId,
          type: txnType,
          amount,
          currency,
          baseCurrency: displayCurrency,
          transactionDate: txnDate,
          merchant,
          description,
          categoryId: categoryId || null,
          paymentMethod,
          notes,
          isReimbursable,
        },
      });
      if (db) {
        setPendingSyncCount(await db.syncOperations.where('status').anyOf(['pending', 'failed']).count());
      }
      setTransactions((prev) => [localTxn, ...prev]);
      toast.info('Saved offline — queued for automatic synchronization.');
      setOpen(false);
      return;
    }

    const res = await fetch('/api/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        accountId: effectiveAccountId,
        type: txnType,
        amount,
        currency,
        transactionDate: txnDate,
        merchant: merchant || null,
        description,
        categoryId: useSplits ? null : categoryId || null,
        paymentMethod,
        notes: notes || null,
        isReimbursable,
        idempotencyKey,
        splits: activeSplits,
      }),
    });

    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
      toast.error(err.error?.message ?? 'Failed to save transaction');
      return;
    }

    toast.success('Transaction recorded');
    setOpen(false);
    setAmount('');
    setMerchant('');
    setDescription('');
    fetchLedger();
  }

  async function handleReverseTransaction(id: string) {
    if (isDemoMode) {
      demo.deleteDemoTransaction(id);
      toast.success('Transaction reversed in Demo Sandbox');
      return;
    }

    const res = await fetch(`/api/transactions/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      toast.error('Failed to reverse transaction');
      return;
    }
    toast.success('Transaction reversed and account balance adjusted');
    fetchLedger();
  }

  async function handleBulkCategorise(targetCatId: string) {
    if (!activeWorkspaceId || selectedIds.size === 0 || isDemoMode) return;
    const res = await fetch('/api/transactions/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        transactionIds: Array.from(selectedIds),
        action: 'categorise',
        categoryId: targetCatId,
      }),
    });
    if (res.ok) {
      toast.success(`Categorized ${selectedIds.size} transaction(s)`);
      setSelectedIds(new Set());
      fetchLedger();
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Transactions Ledger</h1>
          <p className="text-sm text-muted-foreground">
            Search, filter, split across categories, and audit every balance movement.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!isDemoMode && activeWorkspaceId && (
            <Button variant="outline" size="sm" asChild>
              <a href={`/api/reports/export?workspaceId=${activeWorkspaceId}&format=csv`}>
                <Download className="h-4 w-4" />
                Export CSV
              </a>
            </Button>
          )}
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="h-4 w-4" />
                Add Transaction
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-xl">
              <DialogHeader>
                <DialogTitle>Record Financial Transaction</DialogTitle>
                <DialogDescription>
                  Updates the account balance atomically using exact decimal arithmetic.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleCreateTransaction} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Type</Label>
                    <Select
                      value={txnType}
                      onValueChange={(v) => setTxnType(v as TransactionType)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="expense">Expense</SelectItem>
                        <SelectItem value="income">Income</SelectItem>
                        <SelectItem value="refund">Refund</SelectItem>
                        <SelectItem value="reimbursement">Reimbursement</SelectItem>
                        <SelectItem value="debt_received">Debt Received</SelectItem>
                        <SelectItem value="debt_repaid">Debt Repaid</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label>Account</Label>
                    <Select value={effectiveAccountId} onValueChange={setAccountId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Choose account" />
                      </SelectTrigger>
                      <SelectContent>
                        {accounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.name} ({a.currency})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="amount">Amount</Label>
                    <Input
                      id="amount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label>Currency</Label>
                    <Select value={currency} onValueChange={setCurrency}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {CURRENCY_LIST.map((c) => (
                          <SelectItem key={c.code} value={c.code}>
                            {c.code} ({c.symbol})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="date">Date</Label>
                    <Input
                      id="date"
                      type="date"
                      required
                      value={txnDate}
                      onChange={(e) => setTxnDate(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="merchant">Merchant / Payee</Label>
                    <Input
                      id="merchant"
                      placeholder="Swiggy, Amazon, Employer..."
                      value={merchant}
                      onChange={(e) => setMerchant(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="desc">Description</Label>
                  <Input
                    id="desc"
                    placeholder="Optional details or UPI narration"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border p-3">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Split className="h-4 w-4 text-muted-foreground" />
                    Split across multiple categories
                  </div>
                  <input
                    type="checkbox"
                    checked={useSplits}
                    onChange={(e) => setUseSplits(e.target.checked)}
                  />
                </div>

                {!useSplits ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Category</Label>
                      <Select value={categoryId} onValueChange={setCategoryId}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select category" />
                        </SelectTrigger>
                        <SelectContent>
                          {categories.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pm">Payment Method</Label>
                      <Input
                        id="pm"
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value)}
                        placeholder="upi / card / bank_transfer"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 rounded-xl border border-border p-3">
                    {splits.map((s, idx) => (
                      <div key={idx} className="grid grid-cols-5 gap-2">
                        <div className="col-span-3">
                          <Select
                            value={s.categoryId}
                            onValueChange={(v) =>
                              setSplits((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, categoryId: v } : row))
                              )
                            }
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Category" />
                            </SelectTrigger>
                            <SelectContent>
                              {categories.map((c) => (
                                <SelectItem key={c.id} value={c.id}>
                                  {c.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <Input
                          className="col-span-2"
                          type="number"
                          step="0.01"
                          placeholder="Amount"
                          value={s.amount}
                          onChange={(e) =>
                            setSplits((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, amount: e.target.value } : row
                              )
                            )
                          }
                        />
                      </div>
                    ))}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setSplits((prev) => [...prev, { categoryId: '', amount: '' }])}
                    >
                      + Add split row
                    </Button>
                  </div>
                )}

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={isReimbursable}
                    onChange={(e) => setIsReimbursable(e.target.checked)}
                  />
                  Mark as reimbursable expense
                </label>

                <div className="space-y-1.5">
                  <Label htmlFor="notes">Notes</Label>
                  <Textarea
                    id="notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>

                <Button type="submit" className="w-full">
                  Save Transaction
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Filters Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search merchant, description, category..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-[150px]">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              <SelectItem value="expense">Expense</SelectItem>
              <SelectItem value="income">Income</SelectItem>
              <SelectItem value="transfer">Transfer</SelectItem>
              <SelectItem value="refund">Refund</SelectItem>
              <SelectItem value="reimbursement">Reimbursement</SelectItem>
            </SelectContent>
          </Select>

          <Select value={accountFilter} onValueChange={setAccountFilter}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="All accounts" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All accounts</SelectItem>
              {accounts.map((a) => (
                <SelectItem key={a.id} value={a.id}>
                  {a.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {selectedIds.size > 0 && !isDemoMode && (
            <Select onValueChange={handleBulkCategorise}>
              <SelectTrigger className="w-[190px]">
                <SelectValue placeholder={`Categorise ${selectedIds.size} selected`} />
              </SelectTrigger>
              <SelectContent>
                {categories.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    Set: {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </CardContent>
      </Card>

      {/* Transactions List */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {loading ? 'Loading ledger...' : `${filtered.length} transaction(s)`}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {filtered.length === 0 ? (
            <EmptyState
              icon={<ArrowLeftRight className="h-5 w-5" />}
              title="No matching transactions"
              description="Adjust your filters or record a new transaction."
            />
          ) : (
            <div className="divide-y divide-border">
              {filtered.map((txn) => (
                <div
                  key={txn.id}
                  className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${txn.description || txn.id}`}
                      checked={selectedIds.has(txn.id)}
                      onChange={(e) => {
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (e.target.checked) next.add(txn.id);
                          else next.delete(txn.id);
                          return next;
                        });
                      }}
                      className="mt-1 h-4 w-4 rounded"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold">
                          {txn.merchant || txn.description || txn.type}
                        </span>
                        <Badge variant="outline" className="capitalize">
                          {txn.type.replace('_', ' ')}
                        </Badge>
                        {txn.splits.length > 0 && (
                          <Badge variant="info">Split ({txn.splits.length})</Badge>
                        )}
                        {txn.isReimbursable && <Badge variant="warning">Reimbursable</Badge>}
                        {txn.syncStatus === 'pending' && (
                          <Badge variant="warning">
                            <WifiOff className="h-3 w-3" />
                            Pending Sync
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {formatDate(txn.transactionDate)} · {txn.accountName || 'Account'} ·{' '}
                        {txn.categoryName || (txn.splits.length > 0 ? 'Multiple categories' : 'Uncategorized')}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <span
                      className={`financial-number text-sm font-semibold ${
                        txn.type === 'income' || txn.type === 'refund'
                          ? 'text-positive'
                          : txn.type === 'transfer'
                            ? 'text-info'
                            : 'text-foreground'
                      }`}
                    >
                      {txn.type === 'income' || txn.type === 'refund'
                        ? '+'
                        : txn.type === 'expense'
                          ? '-'
                          : ''}
                      {formatCurrency(txn.amount, txn.currency)}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleReverseTransaction(txn.id)}
                      title="Reverse & delete transaction"
                      aria-label="Reverse transaction"
                    >
                      <Trash2 className="h-4 w-4 text-muted-foreground hover:text-negative" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
