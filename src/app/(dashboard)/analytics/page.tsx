'use client';

import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { useDemoComputedAnalytics } from '@/hooks/use-workspace-data';
import { formatCurrency } from '@/lib/utils';
import { useAppStore } from '@/stores/app-store';
import { BarChart3 } from 'lucide-react';

export default function AnalyticsPage() {
  const { activeWorkspaceId, displayCurrency, isDemoMode } = useAppStore();
  const demo = useDemoComputedAnalytics(activeWorkspaceId || '');
  const [startDate, setStartDate] = React.useState(() => {
    const d = new Date();
    d.setUTCMonth(d.getUTCMonth() - 2);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [remoteData, setRemoteData] = React.useState<{
    categories: typeof demo.categories;
    series: Array<{ date: string; income: number; expenses: number }>;
    cashFlow: typeof demo.cashFlow;
  } | null>(null);

  React.useEffect(() => {
    if (isDemoMode || !activeWorkspaceId) return;
    let active = true;
    fetch(
      `/api/reports/summary?workspaceId=${encodeURIComponent(activeWorkspaceId)}&startDate=${startDate}&endDate=${endDate}`
    )
      .then((r) => r.json())
      .then((j) => {
        if (active && j.data) {
          setRemoteData({
            categories: j.data.categories ?? [],
            series: j.data.cashFlowSeries ?? [],
            cashFlow: j.data.cashFlow,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [activeWorkspaceId, endDate, isDemoMode, startDate]);

  const demoSeries = React.useMemo(() => {
    const map = new Map<string, { date: string; income: number; expenses: number }>();
    for (const t of demo.transactions) {
      if (t.type !== 'income' && t.type !== 'expense') continue;
      const row = map.get(t.transactionDate) ?? { date: t.transactionDate, income: 0, expenses: 0 };
      if (t.type === 'income') row.income += Number(t.baseAmount);
      else row.expenses += Number(t.baseAmount);
      map.set(t.transactionDate, row);
    }
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [demo.transactions]);

  const categories = !isDemoMode && remoteData ? remoteData.categories : demo.categories;
  const series = !isDemoMode && remoteData ? remoteData.series : demoSeries;
  const cashFlow = !isDemoMode && remoteData ? remoteData.cashFlow : demo.cashFlow;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Financial Analytics</h1>
          <p className="text-sm text-muted-foreground">
            Multi-period cash flow, category distribution, and gross vs net spending comparison.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-xl border border-input bg-surface px-3 py-2"
          />
          <span>to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-xl border border-input bg-surface px-3 py-2"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase">Income</p>
            <p className="financial-number mt-1 text-xl font-semibold text-positive">
              {formatCurrency(cashFlow.totalIncome, displayCurrency)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase">Gross Expenses</p>
            <p className="financial-number mt-1 text-xl font-semibold">
              {formatCurrency(cashFlow.grossExpenses, displayCurrency)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase">Refunds Linked</p>
            <p className="financial-number mt-1 text-xl font-semibold text-info">
              {formatCurrency(cashFlow.totalRefunds, displayCurrency)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground uppercase">Net Cash Flow</p>
            <p className="financial-number mt-1 text-xl font-semibold">
              {formatCurrency(cashFlow.netCashFlow, displayCurrency)}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Income vs Expenses</CardTitle>
            <CardDescription>Daily comparison across selected date window</CardDescription>
          </CardHeader>
          <CardContent>
            {series.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" />}
                title="No activity in range"
                description="Expand the date range or add transactions."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="income" name="Income" fill="#059669" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="expenses" name="Expenses" fill="#0f172a" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Category Spend Ranking</CardTitle>
            <CardDescription>Includes split-transaction allocations</CardDescription>
          </CardHeader>
          <CardContent>
            {categories.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-5 w-5" />}
                title="No category spend"
                description="Categorized expenses appear here automatically."
              />
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={categories.map((c) => ({
                      name: c.categoryName,
                      amount: Number(c.amount),
                    }))}
                    layout="vertical"
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11 }} />
                    <YAxis dataKey="name" type="category" width={120} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="amount" name="Net Spend" fill="#2563eb" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
