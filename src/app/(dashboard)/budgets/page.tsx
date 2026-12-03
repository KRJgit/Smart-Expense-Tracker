'use client';

import * as React from 'react';
import { PieChart, Plus } from 'lucide-react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useDemoComputedAnalytics, useDemoSandboxStore } from '@/hooks/use-workspace-data';
import { formatCurrency } from '@/lib/utils';
import { useAppStore } from '@/stores/app-store';
import type { Budget, Category } from '@/types/domain';

export default function BudgetsPage() {
  const { activeWorkspaceId, displayCurrency, isDemoMode } = useAppStore();
  const demo = useDemoSandboxStore();
  const demoComputed = useDemoComputedAnalytics(activeWorkspaceId || '');
  const [budgets, setBudgets] = React.useState<Budget[]>([]);
  const [categories, setCategories] = React.useState<Category[]>([]);
  const [open, setOpen] = React.useState(false);

  const [name, setName] = React.useState('');
  const [limit, setLimit] = React.useState('');
  const [categoryId, setCategoryId] = React.useState('');
  const [startDate, setStartDate] = React.useState(() => {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`;
  });
  const [endDate, setEndDate] = React.useState(() => new Date().toISOString().slice(0, 10));

  const loadBudgets = React.useCallback(async () => {
    if (!activeWorkspaceId) return;
    if (isDemoMode) {
      setBudgets(demoComputed.budgets);
      setCategories(demo.categories);
      return;
    }

    const [bRes, cRes] = await Promise.all([
      fetch(`/api/budgets?workspaceId=${encodeURIComponent(activeWorkspaceId)}`),
      fetch(`/api/categories?workspaceId=${encodeURIComponent(activeWorkspaceId)}`),
    ]);
    if (bRes.ok) {
      const json = (await bRes.json()) as { data?: Budget[] };
      setBudgets(json.data ?? []);
    }
    if (cRes.ok) {
      const cJson = (await cRes.json()) as { data?: Category[] };
      setCategories(cJson.data ?? []);
    }
  }, [activeWorkspaceId, demo.categories, demoComputed.budgets, isDemoMode]);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadBudgets();
    });
    return () => {
      active = false;
    };
  }, [loadBudgets]);

  async function handleCreateBudget(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId) return;

    if (isDemoMode) {
      demo.addDemoBudget({
        workspaceId: activeWorkspaceId,
        name,
        periodType: 'monthly',
        categoryId: categoryId || null,
        categoryName: categories.find((c) => c.id === categoryId)?.name,
        amountLimit: limit,
        currency: displayCurrency,
        startDate,
        endDate,
        alertThresholds: [50, 75, 90, 100],
        isActive: true,
      });
      toast.success('Budget created in Demo Sandbox');
      setOpen(false);
      setName('');
      setLimit('');
      return;
    }

    const res = await fetch('/api/budgets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        name,
        periodType: 'monthly',
        amountLimit: limit,
        currency: displayCurrency,
        startDate,
        endDate,
        categoryIds: categoryId ? [categoryId] : [],
      }),
    });

    if (res.ok) {
      toast.success('Budget created');
      setOpen(false);
      setName('');
      setLimit('');
      loadBudgets();
    } else {
      toast.error('Failed to create budget');
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Budgets & Alerts</h1>
          <p className="text-sm text-muted-foreground">
            Track eligible net spending (accounting for refunds and splits) against limits.
          </p>
        </div>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Create Budget
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>New Spending Budget</DialogTitle>
              <DialogDescription>
                Alerts trigger at 50%, 75%, 90%, and 100% utilization.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateBudget} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Budget Name</Label>
                <Input
                  required
                  placeholder="Monthly Dining & Groceries"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Limit ({displayCurrency})</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={limit}
                    onChange={(e) => setLimit(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Category (Optional)</Label>
                  <Select value={categoryId} onValueChange={setCategoryId}>
                    <SelectTrigger>
                      <SelectValue placeholder="All categories" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories
                        .filter((c) => c.kind !== 'income')
                        .map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Start Date</Label>
                  <Input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>End Date</Label>
                  <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                </div>
              </div>
              <Button type="submit" className="w-full">
                Save Budget
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {budgets.length === 0 ? (
        <EmptyState
          icon={<PieChart className="h-5 w-5" />}
          title="No budgets created"
          description="Set monthly or category spending limits with automatic threshold alerts."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {budgets.map((b) => (
            <Card key={b.id}>
              <CardHeader className="flex flex-row items-start justify-between pb-2">
                <div>
                  <CardTitle>{b.name}</CardTitle>
                  <CardDescription>
                    {b.startDate} to {b.endDate}
                  </CardDescription>
                </div>
                <Badge
                  variant={
                    b.utilizationPercent >= 100
                      ? 'negative'
                      : b.utilizationPercent >= 75
                        ? 'warning'
                        : 'positive'
                  }
                >
                  {b.utilizationPercent}% used
                </Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <Progress
                  value={b.utilizationPercent}
                  indicatorClassName={
                    b.utilizationPercent >= 100
                      ? 'bg-negative'
                      : b.utilizationPercent >= 75
                        ? 'bg-warning'
                        : 'bg-positive'
                  }
                />
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">
                    Spent:{' '}
                    <strong className="financial-number text-foreground">
                      {formatCurrency(b.spentAmount, b.currency)}
                    </strong>
                  </span>
                  <span className="text-muted-foreground">
                    Limit:{' '}
                    <strong className="financial-number text-foreground">
                      {formatCurrency(b.amountLimit, b.currency)}
                    </strong>
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  Remaining:{' '}
                  <span className="financial-number font-medium text-foreground">
                    {formatCurrency(b.remainingAmount, b.currency)}
                  </span>
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
