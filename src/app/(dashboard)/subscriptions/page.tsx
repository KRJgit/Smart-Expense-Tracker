'use client';

import * as React from 'react';
import { CalendarClock, Plus } from 'lucide-react';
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
import type { RecurrenceFrequency, SubscriptionItem } from '@/types/domain';

export default function SubscriptionsPage() {
  const { activeWorkspaceId, displayCurrency, isDemoMode } = useAppStore();
  const demo = useDemoSandboxStore();
  const [subs, setSubs] = React.useState<SubscriptionItem[]>([]);
  const [open, setOpen] = React.useState(false);

  const [name, setName] = React.useState('');
  const [provider, setProvider] = React.useState('');
  const [amount, setAmount] = React.useState('');
  const [freq, setFreq] = React.useState<RecurrenceFrequency>('monthly');
  const [nextDate, setNextDate] = React.useState(new Date().toISOString().slice(0, 10));

  const loadSubs = React.useCallback(async () => {
    if (!activeWorkspaceId) return;
    if (isDemoMode) {
      setSubs(demo.subscriptions.filter((s) => s.workspaceId === activeWorkspaceId));
      return;
    }
    const res = await fetch(`/api/subscriptions?workspaceId=${encodeURIComponent(activeWorkspaceId)}`);
    if (res.ok) {
      const j = (await res.json()) as {
        data?: { subscriptions?: Array<Record<string, unknown>> };
      };
      setSubs(
        (j.data?.subscriptions ?? []).map((s) => ({
          id: String(s.id),
          workspaceId: String(s.workspace_id),
          name: String(s.name),
          provider: String(s.provider),
          amount: String(s.amount),
          currency: String(s.currency),
          billingFrequency: s.billing_frequency as RecurrenceFrequency,
          nextPaymentDate: String(s.next_payment_date),
          accountId: s.account_id ? String(s.account_id) : null,
          categoryId: s.category_id ? String(s.category_id) : null,
          status: s.status as SubscriptionItem['status'],
          autoDetected: Boolean(s.auto_detected),
        }))
      );
    }
  }, [activeWorkspaceId, demo.subscriptions, isDemoMode]);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadSubs();
    });
    return () => {
      active = false;
    };
  }, [loadSubs]);

  const monthlyCost = React.useMemo(() => {
    return subs
      .filter((s) => s.status === 'active')
      .reduce((acc, s) => {
        const amt = Number(s.amount);
        if (s.billingFrequency === 'yearly') return acc + amt / 12;
        if (s.billingFrequency === 'quarterly') return acc + amt / 3;
        return acc + amt;
      }, 0);
  }, [subs]);

  async function handleCreateSub(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId) return;

    if (isDemoMode) {
      demo.addDemoSubscription({
        workspaceId: activeWorkspaceId,
        name,
        provider: provider || name,
        amount,
        currency: displayCurrency,
        billingFrequency: freq,
        nextPaymentDate: nextDate,
        accountId: null,
        categoryId: null,
        status: 'active',
        autoDetected: false,
      });
      toast.success('Subscription added');
      setOpen(false);
      setName('');
      setAmount('');
      return;
    }

    const res = await fetch('/api/subscriptions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        name,
        provider: provider || name,
        amount,
        currency: displayCurrency,
        billingFrequency: freq,
        nextPaymentDate: nextDate,
      }),
    });

    if (res.ok) {
      toast.success('Subscription tracked');
      setOpen(false);
      setName('');
      setAmount('');
      loadSubs();
    } else {
      toast.error('Failed to add subscription');
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Subscriptions & Bills</h1>
          <p className="text-sm text-muted-foreground">
            Monitor recurring renewals, upcoming bills, and annualized subscription spend.
          </p>
        </div>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Add Subscription
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Track Subscription</DialogTitle>
              <DialogDescription>Set billing frequency and next renewal date.</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateSub} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Name</Label>
                  <Input required placeholder="Netflix / iCloud+" value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Provider</Label>
                  <Input placeholder="Netflix" value={provider} onChange={(e) => setProvider(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Amount ({displayCurrency})</Label>
                  <Input type="number" step="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Frequency</Label>
                  <Select value={freq} onValueChange={(v) => setFreq(v as RecurrenceFrequency)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="monthly">Monthly</SelectItem>
                      <SelectItem value="quarterly">Quarterly</SelectItem>
                      <SelectItem value="yearly">Yearly</SelectItem>
                      <SelectItem value="weekly">Weekly</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Next Payment Date</Label>
                <Input type="date" value={nextDate} onChange={(e) => setNextDate(e.target.value)} />
              </div>
              <Button type="submit" className="w-full">Save Subscription</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase">Monthly Run Rate</p>
            <p className="financial-number mt-1 text-2xl font-semibold">
              {formatCurrency(monthlyCost.toFixed(2), displayCurrency)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase">Annual Projection</p>
            <p className="financial-number mt-1 text-2xl font-semibold">
              {formatCurrency((monthlyCost * 12).toFixed(2), displayCurrency)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase">Active Subscriptions</p>
            <p className="financial-number mt-1 text-2xl font-semibold">
              {subs.filter((s) => s.status === 'active').length}
            </p>
          </CardContent>
        </Card>
      </div>

      {subs.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="h-5 w-5" />}
          title="No subscriptions tracked"
          description="Add streaming, SaaS, insurance, or utility subscriptions to forecast recurring costs."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {subs.map((s) => (
            <Card key={s.id}>
              <CardHeader className="flex flex-row items-start justify-between pb-2">
                <div>
                  <CardTitle>{s.name}</CardTitle>
                  <CardDescription>
                    {s.provider} · Next billing: {s.nextPaymentDate}
                  </CardDescription>
                </div>
                <Badge variant="outline" className="capitalize">
                  {s.billingFrequency}
                </Badge>
              </CardHeader>
              <CardContent className="flex items-center justify-between">
                <span className="financial-number text-lg font-semibold">
                  {formatCurrency(s.amount, s.currency)}
                </span>
                <Badge variant={s.status === 'active' ? 'positive' : 'warning'}>{s.status}</Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
