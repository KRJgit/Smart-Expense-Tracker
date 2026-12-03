'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Download,
  Landmark,
  Plus,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
  Upload,
  Wallet,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Progress, Skeleton } from '@/components/ui/primitives';
import { useDemoComputedAnalytics } from '@/hooks/use-workspace-data';
import { formatCompactCurrency, formatCurrency, formatDate } from '@/lib/utils';
import { useAppStore } from '@/stores/app-store';
import type { Transaction } from '@/types/domain';

interface SummaryApiData {
  period: { startDate: string; endDate: string };
  cashFlow: {
    totalIncome: string;
    grossExpenses: string;
    totalRefunds: string;
    netExpenses: string;
    netCashFlow: string;
  };
  netWorth: {
    totalAssets: string;
    totalLiabilities: string;
    netWorth: string;
    availableLiquidBalance: string;
  };
  categories: Array<{ categoryId: string; categoryName: string; amount: string; percentage: number }>;
  budgets: Array<{
    id: string;
    name: string;
    amountLimit: string;
    spentAmount: string;
    remainingAmount: string;
    utilizationPercent: number;
    currency: string;
  }>;
  cashFlowSeries: Array<{ date: string; income: number; expenses: number }>;
  savingsProgress: { totalTarget: string; totalSaved: string; percent: number };
  recentTransactions: Transaction[];
}

const CHART_COLORS = ['#0f172a', '#059669', '#2563eb', '#d97706', '#7c3aed', '#dc2626'];

export default function DashboardPage() {
  const { activeWorkspaceId, displayCurrency, isDemoMode } = useAppStore();
  const demoData = useDemoComputedAnalytics(activeWorkspaceId || '');
  const [dateRange, setDateRange] = React.useState<'month' | 'quarter' | 'year'>('month');
  const [loading, setLoading] = React.useState(false);
  const [remoteSummary, setRemoteSummary] = React.useState<SummaryApiData | null>(null);

  const periodDates = React.useMemo(() => {
    const now = new Date();
    const endDate = now.toISOString().slice(0, 10);
    const start = new Date(now);
    if (dateRange === 'month') start.setUTCDate(1);
    else if (dateRange === 'quarter') start.setUTCMonth(start.getUTCMonth() - 3);
    else start.setUTCFullYear(start.getUTCFullYear() - 1);
    return { startDate: start.toISOString().slice(0, 10), endDate };
  }, [dateRange]);

  const loadSummary = React.useCallback(async () => {
    if (isDemoMode || !activeWorkspaceId) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/reports/summary?workspaceId=${encodeURIComponent(activeWorkspaceId)}&startDate=${periodDates.startDate}&endDate=${periodDates.endDate}`
      );
      if (res.ok) {
        const json = (await res.json()) as { data?: SummaryApiData };
        if (json.data) setRemoteSummary(json.data);
      }
    } finally {
      setLoading(false);
    }
  }, [activeWorkspaceId, isDemoMode, periodDates.endDate, periodDates.startDate]);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadSummary();
    });
    return () => {
      active = false;
    };
  }, [loadSummary]);

  const summary: SummaryApiData = React.useMemo(() => {
    if (!isDemoMode && remoteSummary) return remoteSummary;

    const byDate = new Map<string, { date: string; income: number; expenses: number }>();
    for (const t of demoData.transactions) {
      if (t.type !== 'income' && t.type !== 'expense') continue;
      const entry = byDate.get(t.transactionDate) ?? { date: t.transactionDate, income: 0, expenses: 0 };
      if (t.type === 'income') entry.income += Number(t.baseAmount);
      else entry.expenses += Number(t.baseAmount);
      byDate.set(t.transactionDate, entry);
    }

    return {
      period: periodDates,
      cashFlow: demoData.cashFlow,
      netWorth: demoData.netWorth,
      categories: demoData.categories,
      budgets: demoData.budgets,
      cashFlowSeries: Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date)),
      savingsProgress: { totalTarget: '500000.00', totalSaved: '250000.00', percent: 50 },
      recentTransactions: demoData.transactions.slice(0, 8),
    };
  }, [demoData, isDemoMode, periodDates, remoteSummary]);

  const insights = React.useMemo(() => {
    const list: Array<{ title: string; detail: string; variant: 'info' | 'warning' | 'positive' }> = [];
    const topCategory = summary.categories[0];
    if (topCategory) {
      list.push({
        title: `Highest spending: ${topCategory.categoryName}`,
        detail: `${formatCurrency(topCategory.amount, displayCurrency)} (${topCategory.percentage}% of net spending in this period).`,
        variant: 'info',
      });
    }
    for (const b of summary.budgets) {
      if (b.utilizationPercent >= 75) {
        list.push({
          title: `Budget alert: ${b.name}`,
          detail: `${b.utilizationPercent}% used — ${formatCurrency(b.remainingAmount, b.currency)} remaining.`,
          variant: 'warning',
        });
      }
    }
    if (Number(summary.cashFlow.netCashFlow) > 0) {
      list.push({
        title: 'Positive net cash flow',
        detail: `Surplus of ${formatCurrency(summary.cashFlow.netCashFlow, displayCurrency)} recorded for the selected period.`,
        variant: 'positive',
      });
    }
    return list;
  }, [displayCurrency, summary]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Financial Overview</h1>
          <p className="text-sm text-muted-foreground">
            {periodDates.startDate} to {periodDates.endDate} · Base currency {displayCurrency}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-border bg-surface p-1">
            {(['month', 'quarter', 'year'] as const).map((range) => (
              <button
                key={range}
                type="button"
                onClick={() => setDateRange(range)}
                className={`rounded-lg px-3 py-1 text-xs font-medium capitalize transition-colors cursor-pointer ${
                  dateRange === range
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                This {range}
              </button>
            ))}
          </div>

          <Button variant="outline" size="sm" onClick={loadSummary} disabled={loading || isDemoMode}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link href="/reports">
              <Download className="h-3.5 w-3.5" />
              Export
            </Link>
          </Button>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" asChild>
          <Link href="/transactions?new=expense">
            <Plus className="h-3.5 w-3.5" />
            Add Expense
          </Link>
        </Button>
        <Button size="sm" variant="secondary" asChild>
          <Link href="/transactions?new=income">
            <ArrowUpRight className="h-3.5 w-3.5" />
            Add Income
          </Link>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link href="/accounts?transfer=1">
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Transfer
          </Link>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link href="/receipts">
            <Receipt className="h-3.5 w-3.5" />
            Upload Receipt
          </Link>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link href="/imports">
            <Upload className="h-3.5 w-3.5" />
            Import CSV/XLSX
          </Link>
        </Button>
        <Button size="sm" variant="outline" asChild>
          <Link href="/budgets">
            <Target className="h-3.5 w-3.5" />
            Create Budget
          </Link>
        </Button>
      </div>

      {/* KPI Cards */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>TOTAL INCOME</span>
                <ArrowUpRight className="h-4 w-4 text-positive" />
              </div>
              <p className="financial-number mt-2 text-2xl font-semibold text-positive">
                {formatCurrency(summary.cashFlow.totalIncome, displayCurrency)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Excludes internal transfers</p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>NET EXPENSES</span>
                <ArrowDownRight className="h-4 w-4 text-negative" />
              </div>
              <p className="financial-number mt-2 text-2xl font-semibold">
                {formatCurrency(summary.cashFlow.netExpenses, displayCurrency)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Gross {formatCurrency(summary.cashFlow.grossExpenses, displayCurrency)} · Refunds{' '}
                {formatCurrency(summary.cashFlow.totalRefunds, displayCurrency)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>NET CASH FLOW</span>
                <TrendingUp className="h-4 w-4 text-info" />
              </div>
              <p
                className={`financial-number mt-2 text-2xl font-semibold ${
                  Number(summary.cashFlow.netCashFlow) >= 0 ? 'text-positive' : 'text-negative'
                }`}
              >
                {formatCurrency(summary.cashFlow.netCashFlow, displayCurrency)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Available cash {formatCurrency(summary.netWorth.availableLiquidBalance, displayCurrency)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                <span>NET WORTH</span>
                <Landmark className="h-4 w-4 text-foreground" />
              </div>
              <p className="financial-number mt-2 text-2xl font-semibold">
                {formatCurrency(summary.netWorth.netWorth, displayCurrency)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                Assets {formatCompactCurrency(summary.netWorth.totalAssets, displayCurrency)} · Debt{' '}
                {formatCompactCurrency(summary.netWorth.totalLiabilities, displayCurrency)}
              </p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Charts Row */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Cash Flow Over Time</CardTitle>
            <CardDescription>Daily income versus net expenditure</CardDescription>
          </CardHeader>
          <CardContent>
            {summary.cashFlowSeries.length === 0 ? (
              <EmptyState
                icon={<TrendingUp className="h-5 w-5" />}
                title="No cash flow activity yet"
                description="Record your first income or expense transaction to see time-series trends."
              />
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={summary.cashFlowSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                    <YAxis tick={{ fontSize: 11 }} stroke="var(--muted-foreground)" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--surface-elevated)',
                        borderColor: 'var(--border)',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="income"
                      name="Income"
                      stroke="#059669"
                      fill="#059669"
                      fillOpacity={0.14}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="expenses"
                      name="Expenses"
                      stroke="#dc2626"
                      fill="#dc2626"
                      fillOpacity={0.12}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Expense Breakdown</CardTitle>
            <CardDescription>Top spending categories (split-aware)</CardDescription>
          </CardHeader>
          <CardContent>
            {summary.categories.length === 0 ? (
              <EmptyState
                icon={<Wallet className="h-5 w-5" />}
                title="No categorized expenses"
                description="Add expenses to inspect category proportions."
              />
            ) : (
              <div className="space-y-4">
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={summary.categories.slice(0, 6).map((c) => ({
                          name: c.categoryName,
                          value: Number(c.amount),
                        }))}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={45}
                        outerRadius={72}
                        paddingAngle={3}
                      >
                        {summary.categories.slice(0, 6).map((_, idx) => (
                          <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2">
                  {summary.categories.slice(0, 5).map((cat, idx) => (
                    <div key={cat.categoryId} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                        />
                        <span className="truncate font-medium">{cat.categoryName}</span>
                      </div>
                      <span className="financial-number text-muted-foreground">
                        {formatCurrency(cat.amount, displayCurrency)} ({cat.percentage}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Budgets, Insights & Recent Transactions */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Active Budgets</CardTitle>
            <CardDescription>Utilization against spending limits</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {summary.budgets.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No active budgets configured yet.{' '}
                <Link href="/budgets" className="font-medium text-foreground underline">
                  Create one
                </Link>
              </p>
            ) : (
              summary.budgets.slice(0, 4).map((b) => (
                <div key={b.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{b.name}</span>
                    <span className="financial-number text-xs text-muted-foreground">
                      {b.utilizationPercent}%
                    </span>
                  </div>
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
                  <div className="flex justify-between text-[11px] text-muted-foreground">
                    <span>Spent {formatCurrency(b.spentAmount, b.currency)}</span>
                    <span>Remaining {formatCurrency(b.remainingAmount, b.currency)}</span>
                  </div>
                </div>
              ))
            )}

            <div className="border-t border-border pt-3">
              <div className="flex items-center justify-between text-xs font-medium">
                <span>Savings Goals Progress</span>
                <span>{summary.savingsProgress.percent}%</span>
              </div>
              <Progress value={summary.savingsProgress.percent} className="mt-1.5" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" />
              Financial Insights
            </CardTitle>
            <CardDescription>Derived strictly from persisted ledger activity</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {insights.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Add transactions and budgets to unlock real-time insights.
              </p>
            ) : (
              insights.map((ins, i) => (
                <div key={i} className="rounded-xl border border-border bg-muted/40 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold">{ins.title}</p>
                    <Badge variant={ins.variant}>
                      {ins.variant === 'warning' ? <ShieldAlert className="h-3 w-3" /> : null}
                      {ins.variant}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{ins.detail}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Transactions</CardTitle>
              <CardDescription>Latest posted entries</CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/transactions">View all</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {summary.recentTransactions.length === 0 ? (
              <p className="text-sm text-muted-foreground">No transactions yet.</p>
            ) : (
              summary.recentTransactions.slice(0, 6).map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 border-b border-border/60 pb-2.5 last:border-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">
                      {t.merchant || t.description || t.type}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {formatDate(t.transactionDate)} · {t.categoryName || t.type}
                    </p>
                  </div>
                  <span
                    className={`financial-number shrink-0 text-sm font-semibold ${
                      t.type === 'income' || t.type === 'refund'
                        ? 'text-positive'
                        : t.type === 'transfer'
                          ? 'text-info'
                          : 'text-foreground'
                    }`}
                  >
                    {t.type === 'income' || t.type === 'refund' ? '+' : t.type === 'expense' ? '-' : ''}
                    {formatCurrency(t.amount, t.currency)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
