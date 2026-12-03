'use client';

import * as React from 'react';
import { Plus, Target } from 'lucide-react';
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
import { Label, Progress } from '@/components/ui/primitives';
import { useDemoSandboxStore } from '@/hooks/use-workspace-data';
import { formatCurrency } from '@/lib/utils';
import { useAppStore } from '@/stores/app-store';
import type { SavingsGoal } from '@/types/domain';

export default function SavingsPage() {
  const { activeWorkspaceId, displayCurrency, isDemoMode } = useAppStore();
  const demo = useDemoSandboxStore();
  const [goals, setGoals] = React.useState<SavingsGoal[]>([]);
  const [openCreate, setOpenCreate] = React.useState(false);
  const [contribGoal, setContribGoal] = React.useState<SavingsGoal | null>(null);
  const [contribAmount, setContribAmount] = React.useState('');

  const [name, setName] = React.useState('');
  const [targetAmount, setTargetAmount] = React.useState('');
  const [targetDate, setTargetDate] = React.useState('');

  const loadGoals = React.useCallback(async () => {
    if (!activeWorkspaceId) return;
    if (isDemoMode) {
      setGoals(demo.savingsGoals.filter((g) => g.workspaceId === activeWorkspaceId));
      return;
    }
    const res = await fetch(`/api/savings/goals?workspaceId=${encodeURIComponent(activeWorkspaceId)}`);
    if (res.ok) {
      const j = (await res.json()) as { data?: SavingsGoal[] };
      setGoals(j.data ?? []);
    }
  }, [activeWorkspaceId, demo.savingsGoals, isDemoMode]);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadGoals();
    });
    return () => {
      active = false;
    };
  }, [loadGoals]);

  async function handleCreateGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId) return;

    if (isDemoMode) {
      demo.addDemoGoal({
        workspaceId: activeWorkspaceId,
        name,
        category: 'general',
        targetAmount,
        currentAmount: '0.00',
        currency: displayCurrency,
        targetDate: targetDate || null,
        accountId: null,
        status: 'active',
      });
      toast.success('Savings goal created');
      setOpenCreate(false);
      setName('');
      setTargetAmount('');
      return;
    }

    const res = await fetch('/api/savings/goals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        name,
        targetAmount,
        currency: displayCurrency,
        targetDate: targetDate || null,
      }),
    });
    if (res.ok) {
      toast.success('Savings goal created');
      setOpenCreate(false);
      setName('');
      setTargetAmount('');
      loadGoals();
    } else {
      toast.error('Failed to create savings goal');
    }
  }

  async function handleContribute(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId || !contribGoal) return;

    if (isDemoMode) {
      demo.contributeDemoGoal(contribGoal.id, contribAmount);
      toast.success('Contribution recorded (not counted as income)');
      setContribGoal(null);
      setContribAmount('');
      return;
    }

    const res = await fetch('/api/savings/goals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        goalId: contribGoal.id,
        amount: contribAmount,
      }),
    });
    if (res.ok) {
      toast.success('Contribution recorded');
      setContribGoal(null);
      setContribAmount('');
      loadGoals();
    } else {
      toast.error('Failed to record contribution');
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Savings Goals</h1>
          <p className="text-sm text-muted-foreground">
            Track emergency funds, travel, home purchases, and suggested monthly savings targets.
          </p>
        </div>

        <Dialog open={openCreate} onOpenChange={setOpenCreate}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="h-4 w-4" />
              New Goal
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Savings Goal</DialogTitle>
              <DialogDescription>
                Contributions track goal progress without inflating income figures.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateGoal} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Goal Name</Label>
                <Input
                  required
                  placeholder="Emergency Fund / Home Downpayment"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Target Amount ({displayCurrency})</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={targetAmount}
                    onChange={(e) => setTargetAmount(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Target Date (Optional)</Label>
                  <Input
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                  />
                </div>
              </div>
              <Button type="submit" className="w-full">
                Create Goal
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {goals.length === 0 ? (
        <EmptyState
          icon={<Target className="h-5 w-5" />}
          title="No savings goals yet"
          description="Create your first goal to calculate target milestones and monthly savings pace."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {goals.map((g) => (
            <Card key={g.id}>
              <CardHeader className="flex flex-row items-start justify-between pb-2">
                <div>
                  <CardTitle>{g.name}</CardTitle>
                  <CardDescription>
                    {g.targetDate ? `Target date: ${g.targetDate}` : 'Flexible timeline'}
                  </CardDescription>
                </div>
                <Badge variant={g.status === 'completed' ? 'positive' : 'info'}>
                  {g.progressPercent}%
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <Progress value={g.progressPercent} indicatorClassName="bg-positive" />
                <div className="flex justify-between text-xs">
                  <span>
                    Saved:{' '}
                    <strong className="financial-number">
                      {formatCurrency(g.currentAmount, g.currency)}
                    </strong>
                  </span>
                  <span>
                    Target:{' '}
                    <strong className="financial-number">
                      {formatCurrency(g.targetAmount, g.currency)}
                    </strong>
                  </span>
                </div>
                {g.suggestedMonthlyContribution && (
                  <p className="text-xs text-muted-foreground">
                    Suggested pace:{' '}
                    <span className="financial-number font-medium text-foreground">
                      {formatCurrency(g.suggestedMonthlyContribution, g.currency)}/mo
                    </span>
                  </p>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={() => setContribGoal(g)}
                >
                  Log Contribution
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={Boolean(contribGoal)} onOpenChange={(o) => !o && setContribGoal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Contribute to {contribGoal?.name}</DialogTitle>
            <DialogDescription>Record an allocation toward this goal.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleContribute} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Amount ({contribGoal?.currency})</Label>
              <Input
                type="number"
                step="0.01"
                min="1"
                required
                value={contribAmount}
                onChange={(e) => setContribAmount(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full">
              Record Contribution
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
