'use client';

import * as React from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/primitives';
import { useDemoSandboxStore } from '@/hooks/use-workspace-data';
import {
  generateTransactionsCsv,
  generateTransactionsPdf,
  generateTransactionsXlsx,
} from '@/lib/exports/generator';
import { useAppStore } from '@/stores/app-store';

export default function ReportsPage() {
  const { activeWorkspaceId, activeWorkspaceName, displayCurrency, isDemoMode } = useAppStore();
  const demo = useDemoSandboxStore();
  const [startDate, setStartDate] = React.useState('2026-01-01');
  const [endDate, setEndDate] = React.useState(() => new Date().toISOString().slice(0, 10));

  async function handleDemoExport(format: 'csv' | 'xlsx' | 'pdf') {
    if (!activeWorkspaceId) return;
    const txns = demo.transactions.filter(
      (t) =>
        t.workspaceId === activeWorkspaceId &&
        t.transactionDate >= startDate &&
        t.transactionDate <= endDate
    );
    const meta = {
      workspaceName: activeWorkspaceName,
      currency: displayCurrency,
      startDate,
      endDate,
      generatedAt: new Date().toISOString(),
    };

    let blob: Blob;
    if (format === 'csv') {
      blob = new Blob([generateTransactionsCsv(txns, meta)], { type: 'text/csv;charset=utf-8' });
    } else if (format === 'xlsx') {
      const bytes = await generateTransactionsXlsx(txns, meta);
      blob = new Blob([Buffer.from(bytes)], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
    } else {
      const bytes = generateTransactionsPdf(txns, meta);
      blob = new Blob([Buffer.from(bytes)], { type: 'application/pdf' });
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smart-expense-report-${startDate}-${endDate}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${format.toUpperCase()} report`);
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reports & Document Exports</h1>
        <p className="text-sm text-muted-foreground">
          Generate CSV, Excel (XLSX), and PDF financial reports with period metadata and timestamps.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Configure Export Range</CardTitle>
          <CardDescription>
            Exports use private authenticated requests—never public report URLs.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Start Date</Label>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>End Date</Label>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {(['csv', 'xlsx', 'pdf'] as const).map((fmt) =>
              isDemoMode || !activeWorkspaceId ? (
                <Button key={fmt} variant="outline" onClick={() => handleDemoExport(fmt)}>
                  {fmt === 'pdf' ? (
                    <FileText className="h-4 w-4" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" />
                  )}
                  Download {fmt.toUpperCase()}
                </Button>
              ) : (
                <Button key={fmt} variant="outline" asChild>
                  <a
                    href={`/api/reports/export?workspaceId=${encodeURIComponent(activeWorkspaceId)}&format=${fmt}&startDate=${startDate}&endDate=${endDate}`}
                  >
                    <Download className="h-4 w-4" />
                    Download {fmt.toUpperCase()}
                  </a>
                </Button>
              )
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
