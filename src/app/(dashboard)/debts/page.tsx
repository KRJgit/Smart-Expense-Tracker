'use client';

import * as React from 'react';
import { HandCoins, Plus } from 'lucide-react';
import { toast } from 'sonner';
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
import { formatCurrency } from '@/lib/utils';
import { useAppStore } from '@/stores/app-store';
import type { DebtRecord } from '@/types/domain';

export default function DebtsPage() {
  const { activeWorkspaceId, displayCurrency, isDemoMode } = useAppStore();
  const demo = useDemoSandboxStore();
  const [debts, setDebts] = React.useState<DebtRecord[]>([]);
  const [open, setOpen] = React.useState(false);

  const [direction, setDirection] = React.useState<'owed_by_me' | 'owed_to_me'>('owed_by_me');
  const [counterparty, setCounterparty] = React.useState('');
  const [principal, setPrincipal] = React.useState('');
  const [rate, setRate] = React.useState('0');
  const [dueDate, setDueDate] = React.useState('');

  const loadDebts = React.useCallback(async () => {
    if (!activeWorkspaceId) return;
    if (isDemoMode) {
      setDebts(demo.debts.filter((d) => d.workspaceId === activeWorkspaceId));
      return;
    }
    const res = await fetch(`/api/debts?workspaceId=${encodeURIComponent(activeWorkspaceId)}`);
    if (res.ok) {
      const j = (await res.json()) as { data?: Array<Record<string, unknown>> };
      setDebts(
        (j.data ?? []).map((d) => ({
          id: String(d.id),
          workspaceId: String(d.workspace_id),
          direction: d.direction as DebtRecord['direction'],
          counterparty: String(d.counterparty),
          principalAmount: String(d.principal_amount),
          outstandingPrincipal: String(d.outstanding_principal),
          interestRateAnnual: String(d.interest_rate_annual),
          currency: String(d.currency),
          dueDate: d.due_date ? String(d.due_date) : null,
          status: d.status as DebtRecord['status'],
          notes: d.notes ? String(d.notes) : null,
        }))
      );
    }
  }, [activeWorkspaceId, demo.debts, isDemoMode]);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadDebts();
    });
    return () => {
      active = false;
    };
  }, [loadDebts]);

  async function handleCreateDebt(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId) return;

    if (isDemoMode) {
      demo.addDemoDebt({
        workspaceId: activeWorkspaceId,
        direction,
        counterparty,
        principalAmount: principal,
        outstandingPrincipal: principal,
        interestRateAnnual: rate,
        currency: displayCurrency,
        dueDate: dueDate || null,
        status: 'active',
        notes: null,
      });
      toast.success('Debt record added');
      setOpen(false);
      setCounterparty('');
      setPrincipal('');
      return;
    }

    const res = await fetch('/api/debts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        direction,
        counterparty,
        principalAmount: principal,
        interestRateAnnual: rate,
        currency: displayCurrency,
        dueDate: dueDate || null,
      }),
    });

    if (res.ok) {
      toast.success('Debt record created');
      setOpen(false);
      setCounterparty('');
      setPrincipal('');
      loadDebts();
    } else {
      toast.error('Failed to create debt record');
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Debts & Lending</h1>
          <p className="text-sm text-muted-foreground">
            Separate principal from interest and track amounts owed by or to you without distorting spending.
          </p>
        </div>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Add Loan / Lending
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Record Borrowing or Lending</DialogTitle>
              <DialogDescription>Tracks principal and annual interest rate separately.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateDebt} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Direction</Label>
                <Select
                  value={direction}
                  onValueChange={(v) => setDirection(v as 'owed_by_me' | 'owed_to_me')}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="owed_by_me">Borrowed (Owed by me)</SelectItem>
                    <SelectItem value="owed_to_me">Lent (Owed to me)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Counterparty / Lender</Label>
                <Input
                  required
                  placeholder="HDFC Loan / Friend Name"
                  value={counterparty}
                  onChange={(e) => setCounterparty(e.target.value)}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Principal</Label>
                  <Input
                    type="number"
                    step="0.01"
                    required
                    value={principal}
                    onChange={(e) => setPrincipal(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Interest % p.a.</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={rate}
                    onChange={(e) => setRate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Due Date</Label>
                  <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
                </div>
              </div>
              <Button type="submit" className="w-full">
                Save Record
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {debts.length === 0 ? (
        <EmptyState
          icon={<HandCoins className="h-5 w-5" />}
          title="No active loans or lending records"
          description="Track borrowed funds, personal lending, interest rates, and partial repayments."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {debts.map((d) => (
            <Card key={d.id}>
              <CardHeader className="flex flex-row items-start justify-between pb-2">
                <div>
                  <CardTitle>{d.counterparty}</CardTitle>
                  <CardDescription>
                    {d.interestRateAnnual}% p.a. · {d.dueDate ? `Due ${d.dueDate}` : 'No fixed due date'}
                  </CardDescription>
                </div>
                <Badge variant={d.direction === 'owed_to_me' ? 'positive' : 'warning'}>
                  {d.direction === 'owed_to_me' ? 'Receivable' : 'Payable'}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Outstanding Principal</span>
                  <span className="financial-number font-semibold">
                    {formatCurrency(d.outstandingPrincipal, d.currency)}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-muted-foreground">
                  <span>Original Principal</span>
                  <span className="financial-number">
                    {formatCurrency(d.principalAmount, d.currency)}
                  </span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
