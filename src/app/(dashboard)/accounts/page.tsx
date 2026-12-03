'use client';

import * as React from 'react';
import { ArrowLeftRight, CheckCircle2, CreditCard, Landmark, Plus, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { CURRENCY_LIST } from '@/config/currencies';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useDemoSandboxStore } from '@/hooks/use-workspace-data';
import { formatCurrency, generateIdempotencyKey } from '@/lib/utils';
import { useAppStore } from '@/stores/app-store';
import type { Account, AccountType } from '@/types/domain';

export default function AccountsPage() {
  const { activeWorkspaceId, displayCurrency, isDemoMode } = useAppStore();
  const demo = useDemoSandboxStore();
  const [accounts, setAccounts] = React.useState<Account[]>([]);
  const [openAdd, setOpenAdd] = React.useState(false);
  const [openTransfer, setOpenTransfer] = React.useState(false);
  const [reconcileAcc, setReconcileAcc] = React.useState<Account | null>(null);
  const [statementBal, setStatementBal] = React.useState('');

  // Create account form
  const [name, setName] = React.useState('');
  const [accountType, setAccountType] = React.useState<AccountType>('savings');
  const [institution, setInstitution] = React.useState('');
  const [currency, setCurrency] = React.useState(displayCurrency || 'INR');
  const [openingBalance, setOpeningBalance] = React.useState('0');
  const [maskedRef, setMaskedRef] = React.useState('');

  // Transfer form
  const [fromId, setFromId] = React.useState('');
  const [toId, setToId] = React.useState('');
  const [transferAmount, setTransferAmount] = React.useState('');
  const [transferDesc, setTransferDesc] = React.useState('Internal account transfer');
  const [isCardPayment, setIsCardPayment] = React.useState(false);

  const loadAccounts = React.useCallback(async () => {
    if (!activeWorkspaceId) return;
    if (isDemoMode) {
      setAccounts(demo.accounts.filter((a) => a.workspaceId === activeWorkspaceId));
      return;
    }
    const res = await fetch(`/api/accounts?workspaceId=${encodeURIComponent(activeWorkspaceId)}`);
    if (res.ok) {
      const json = (await res.json()) as { data?: Account[] };
      setAccounts(json.data ?? []);
    }
  }, [activeWorkspaceId, demo.accounts, isDemoMode]);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadAccounts();
    });
    return () => {
      active = false;
    };
  }, [loadAccounts]);

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId) return;

    if (isDemoMode) {
      demo.addDemoAccount({
        workspaceId: activeWorkspaceId,
        name,
        accountType,
        institution: institution || null,
        currency,
        openingBalance,
        currentBalance: openingBalance,
        maskedReference: maskedRef ? `•••• ${maskedRef.slice(-4)}` : null,
        isArchived: false,
        notes: null,
      });
      toast.success('Account added to Demo Sandbox');
      setOpenAdd(false);
      setName('');
      return;
    }

    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        name,
        accountType,
        institution: institution || null,
        currency,
        openingBalance,
        maskedReference: maskedRef || null,
      }),
    });

    if (!res.ok) {
      toast.error('Failed to create account');
      return;
    }
    toast.success('Account created');
    setOpenAdd(false);
    setName('');
    loadAccounts();
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId || !fromId || !toId || fromId === toId) {
      toast.error('Choose distinct source and destination accounts.');
      return;
    }

    const date = new Date().toISOString().slice(0, 10);
    if (isDemoMode) {
      demo.addDemoTransfer({
        workspaceId: activeWorkspaceId,
        fromAccountId: fromId,
        toAccountId: toId,
        amount: transferAmount,
        currency: displayCurrency,
        date,
        description: transferDesc,
      });
      toast.success('Transfer recorded (excluded from income/expenses)');
      setOpenTransfer(false);
      setTransferAmount('');
      return;
    }

    const res = await fetch('/api/transactions/transfer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        fromAccountId: fromId,
        toAccountId: toId,
        amount: transferAmount,
        currency: displayCurrency,
        transactionDate: date,
        description: transferDesc,
        isCreditCardPayment: isCardPayment,
        idempotencyKey: generateIdempotencyKey('trf'),
      }),
    });

    if (!res.ok) {
      toast.error('Transfer failed');
      return;
    }

    toast.success('Transfer completed atomically');
    setOpenTransfer(false);
    setTransferAmount('');
    loadAccounts();
  }

  async function handleReconcile(e: React.FormEvent) {
    e.preventDefault();
    if (!reconcileAcc) return;
    if (isDemoMode) {
      toast.info('Reconciliation preview complete in Demo Sandbox.');
      setReconcileAcc(null);
      return;
    }
    const res = await fetch(`/api/accounts/${reconcileAcc.id}/reconcile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        statementDate: new Date().toISOString().slice(0, 10),
        statementBalance: statementBal,
        createAdjustment: true,
      }),
    });
    if (res.ok) {
      toast.success('Account reconciled');
      setReconcileAcc(null);
      loadAccounts();
    } else {
      toast.error('Reconciliation failed');
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Accounts & Wallets</h1>
          <p className="text-sm text-muted-foreground">
            Track banks, UPI-linked accounts, credit cards, wallets, and investment accounts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Dialog open={openTransfer} onOpenChange={setOpenTransfer}>
            <DialogTrigger asChild>
              <Button variant="outline" size="sm">
                <ArrowLeftRight className="h-4 w-4" />
                Transfer / Card Payment
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Transfer Between Owned Accounts</DialogTitle>
                <DialogDescription>
                  Creates linked ledger entries and never double-counts income or card spending.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleTransfer} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>From Account</Label>
                  <Select value={fromId} onValueChange={setFromId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Source account" />
                    </SelectTrigger>
                    <SelectContent>
                      {accounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name} ({formatCurrency(a.currentBalance, a.currency)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>To Account</Label>
                  <Select value={toId} onValueChange={setToId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Destination account" />
                    </SelectTrigger>
                    <SelectContent>
                      {accounts.map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name} ({formatCurrency(a.currentBalance, a.currency)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Amount</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Description</Label>
                  <Input value={transferDesc} onChange={(e) => setTransferDesc(e.target.value)} />
                </div>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={isCardPayment}
                    onChange={(e) => setIsCardPayment(e.target.checked)}
                  />
                  Credit card bill repayment
                </label>
                <Button type="submit" className="w-full">
                  Execute Transfer
                </Button>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={openAdd} onOpenChange={setOpenAdd}>
            <DialogTrigger asChild>
              <Button size="sm">
                <Plus className="h-4 w-4" />
                Add Account
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create Financial Account</DialogTitle>
                <DialogDescription>Add a bank, card, wallet, or cash account.</DialogDescription>
              </DialogHeader>
              <form onSubmit={handleCreateAccount} className="space-y-4">
                <div className="space-y-1.5">
                  <Label>Account Name</Label>
                  <Input
                    required
                    placeholder="SBI Savings / Axis Credit Card"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Type</Label>
                    <Select
                      value={accountType}
                      onValueChange={(v) => setAccountType(v as AccountType)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="savings">Savings</SelectItem>
                        <SelectItem value="current">Current</SelectItem>
                        <SelectItem value="bank">Bank Account</SelectItem>
                        <SelectItem value="upi">UPI Linked</SelectItem>
                        <SelectItem value="credit_card">Credit Card</SelectItem>
                        <SelectItem value="debit_card">Debit Card</SelectItem>
                        <SelectItem value="wallet">Digital Wallet</SelectItem>
                        <SelectItem value="cash">Cash</SelectItem>
                        <SelectItem value="investment">Investment</SelectItem>
                      </SelectContent>
                    </Select>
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
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Institution</Label>
                    <Input value={institution} onChange={(e) => setInstitution(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Opening Balance</Label>
                    <Input
                      type="number"
                      step="0.01"
                      value={openingBalance}
                      onChange={(e) => setOpeningBalance(e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>Last 4 Digits (Masked Reference)</Label>
                  <Input
                    maxLength={12}
                    placeholder="4821"
                    value={maskedRef}
                    onChange={(e) => setMaskedRef(e.target.value)}
                  />
                </div>
                <Button type="submit" className="w-full">
                  Save Account
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {accounts.length === 0 ? (
        <EmptyState
          icon={<Wallet className="h-5 w-5" />}
          title="No accounts added yet"
          description="Add your bank account, credit card, or UPI wallet to start tracking balances."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {accounts.map((acc) => (
            <Card key={acc.id}>
              <CardHeader className="flex flex-row items-start justify-between pb-2">
                <div>
                  <CardTitle className="text-base">{acc.name}</CardTitle>
                  <CardDescription>
                    {acc.institution || acc.accountType.replace('_', ' ')}
                    {acc.maskedReference ? ` · ${acc.maskedReference}` : ''}
                  </CardDescription>
                </div>
                <Badge variant="outline" className="capitalize">
                  {acc.accountType === 'credit_card' ? (
                    <CreditCard className="h-3 w-3" />
                  ) : (
                    <Landmark className="h-3 w-3" />
                  )}
                  {acc.accountType.replace('_', ' ')}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-4">
                <p
                  className={`financial-number text-2xl font-semibold ${
                    Number(acc.currentBalance) < 0 ? 'text-negative' : 'text-foreground'
                  }`}
                >
                  {formatCurrency(acc.currentBalance, acc.currency)}
                </p>
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Opening: {formatCurrency(acc.openingBalance, acc.currency)}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setReconcileAcc(acc);
                      setStatementBal(acc.currentBalance);
                    }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Reconcile
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Reconcile Dialog */}
      <Dialog open={Boolean(reconcileAcc)} onOpenChange={(o) => !o && setReconcileAcc(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reconcile {reconcileAcc?.name}</DialogTitle>
            <DialogDescription>
              Compare your bank statement balance against the ledger balance.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReconcile} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Statement Closing Balance</Label>
              <Input
                type="number"
                step="0.01"
                required
                value={statementBal}
                onChange={(e) => setStatementBal(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full">
              Confirm Reconciliation
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
