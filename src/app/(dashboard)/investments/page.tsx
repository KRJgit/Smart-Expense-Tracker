'use client';

import * as React from 'react';
import { Plus, TrendingUp } from 'lucide-react';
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
import type { InvestmentHolding } from '@/types/domain';

export default function InvestmentsPage() {
  const { activeWorkspaceId, displayCurrency, isDemoMode } = useAppStore();
  const demo = useDemoSandboxStore();
  const [holdings, setHoldings] = React.useState<InvestmentHolding[]>([]);
  const [open, setOpen] = React.useState(false);

  const [assetName, setAssetName] = React.useState('');
  const [symbol, setSymbol] = React.useState('');
  const [assetType, setAssetType] = React.useState<InvestmentHolding['assetType']>('mutual_fund');
  const [units, setUnits] = React.useState('');
  const [buyPrice, setBuyPrice] = React.useState('');
  const [currentPrice, setCurrentPrice] = React.useState('');

  const loadHoldings = React.useCallback(async () => {
    if (!activeWorkspaceId) return;
    if (isDemoMode) {
      setHoldings(demo.investments.filter((h) => h.workspaceId === activeWorkspaceId));
      return;
    }
    const res = await fetch(`/api/investments?workspaceId=${encodeURIComponent(activeWorkspaceId)}`);
    if (res.ok) {
      const j = (await res.json()) as { data?: { holdings?: Array<Record<string, unknown>> } };
      setHoldings(
        (j.data?.holdings ?? []).map((h) => ({
          id: String(h.id),
          workspaceId: String(h.workspace_id),
          accountId: null,
          assetName: String(h.asset_name),
          symbol: h.symbol ? String(h.symbol) : null,
          assetType: h.asset_type as InvestmentHolding['assetType'],
          units: String(h.units),
          averageBuyPrice: String(h.average_buy_price),
          currentPrice: String(h.current_price),
          currency: String(h.currency),
          valuationSource: h.valuation_source as InvestmentHolding['valuationSource'],
          lastValuedAt: String(h.last_valued_at),
        }))
      );
    }
  }, [activeWorkspaceId, demo.investments, isDemoMode]);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadHoldings();
    });
    return () => {
      active = false;
    };
  }, [loadHoldings]);

  async function handleAddHolding(e: React.FormEvent) {
    e.preventDefault();
    if (!activeWorkspaceId) return;

    if (isDemoMode) {
      demo.addDemoInvestment({
        workspaceId: activeWorkspaceId,
        accountId: null,
        assetName,
        symbol: symbol || null,
        assetType,
        units,
        averageBuyPrice: buyPrice,
        currentPrice,
        currency: displayCurrency,
        valuationSource: 'user_entered',
        lastValuedAt: new Date().toISOString(),
      });
      toast.success('Holding added');
      setOpen(false);
      setAssetName('');
      return;
    }

    const res = await fetch('/api/investments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        assetName,
        symbol: symbol || null,
        assetType,
        units,
        averageBuyPrice: buyPrice,
        currentPrice,
        currency: displayCurrency,
        valuationSource: 'user_entered',
      }),
    });

    if (res.ok) {
      toast.success('Investment holding added');
      setOpen(false);
      setAssetName('');
      loadHoldings();
    } else {
      toast.error('Failed to save holding');
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Investment Portfolio</h1>
          <p className="text-sm text-muted-foreground">
            Track stocks, mutual funds, ETFs, fixed deposits, and bonds with transparent valuation sources.
          </p>
        </div>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm">
              <Plus className="h-4 w-4" />
              Add Holding
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Investment Holding</DialogTitle>
              <DialogDescription>
                User-entered prices are clearly tagged separately from live market feeds.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleAddHolding} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Asset Name</Label>
                  <Input required value={assetName} onChange={(e) => setAssetName(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Type</Label>
                  <Select
                    value={assetType}
                    onValueChange={(v) => setAssetType(v as InvestmentHolding['assetType'])}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="mutual_fund">Mutual Fund</SelectItem>
                      <SelectItem value="stock">Stock</SelectItem>
                      <SelectItem value="etf">ETF</SelectItem>
                      <SelectItem value="fixed_deposit">Fixed Deposit</SelectItem>
                      <SelectItem value="bond">Bond</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Symbol (Optional)</Label>
                  <Input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} />
                </div>
                <div className="space-y-1.5">
                  <Label>Units</Label>
                  <Input type="number" step="0.0001" required value={units} onChange={(e) => setUnits(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Avg Buy Price</Label>
                  <Input type="number" step="0.01" required value={buyPrice} onChange={(e) => setBuyPrice(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>Current Price</Label>
                  <Input type="number" step="0.01" required value={currentPrice} onChange={(e) => setCurrentPrice(e.target.value)} />
                </div>
              </div>
              <Button type="submit" className="w-full">Save Holding</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {holdings.length === 0 ? (
        <EmptyState
          icon={<TrendingUp className="h-5 w-5" />}
          title="No investments recorded"
          description="Add stocks, mutual funds, or fixed deposits to track unrealized gains and net worth."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {holdings.map((h) => {
            const cost = Number(h.units) * Number(h.averageBuyPrice);
            const val = Number(h.units) * Number(h.currentPrice);
            const gain = val - cost;
            return (
              <Card key={h.id}>
                <CardHeader className="flex flex-row items-start justify-between pb-2">
                  <div>
                    <CardTitle>{h.assetName}</CardTitle>
                    <CardDescription>
                      {h.assetType.replace('_', ' ')} · {h.units} units
                    </CardDescription>
                  </div>
                  <Badge variant="outline">{h.valuationSource.replace('_', ' ')}</Badge>
                </CardHeader>
                <CardContent className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Current Value</span>
                    <span className="financial-number font-semibold">
                      {formatCurrency(val.toFixed(2), h.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Unrealized P&L</span>
                    <span
                      className={`financial-number font-medium ${
                        gain >= 0 ? 'text-positive' : 'text-negative'
                      }`}
                    >
                      {gain >= 0 ? '+' : ''}
                      {formatCurrency(gain.toFixed(2), h.currency)}
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
