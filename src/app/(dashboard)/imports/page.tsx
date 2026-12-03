'use client';

import * as React from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Label } from '@/components/ui/primitives';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useDemoSandboxStore } from '@/hooks/use-workspace-data';
import type { ParsedImportRow } from '@/lib/imports/parser';
import { useAppStore } from '@/stores/app-store';
import type { Account } from '@/types/domain';

export default function ImportsPage() {
  const { activeWorkspaceId, isDemoMode } = useAppStore();
  const demo = useDemoSandboxStore();
  const [remoteAccounts, setRemoteAccounts] = React.useState<Account[]>([]);
  const [accountId, setAccountId] = React.useState('');
  const [fileName, setFileName] = React.useState('');
  const [rows, setRows] = React.useState<ParsedImportRow[]>([]);
  const [selectedRowNums, setSelectedRowNums] = React.useState<Set<number>>(new Set());
  const [uploading, setUploading] = React.useState(false);

  React.useEffect(() => {
    if (!activeWorkspaceId || isDemoMode) return;
    let active = true;
    fetch(`/api/accounts?workspaceId=${encodeURIComponent(activeWorkspaceId)}`)
      .then((r) => r.json())
      .then((j) => {
        if (active) setRemoteAccounts(j.data ?? []);
      });
    return () => {
      active = false;
    };
  }, [activeWorkspaceId, isDemoMode]);

  const accounts = React.useMemo(
    () =>
      isDemoMode
        ? demo.accounts.filter((a) => a.workspaceId === activeWorkspaceId)
        : remoteAccounts,
    [activeWorkspaceId, demo.accounts, isDemoMode, remoteAccounts]
  );

  const effectiveAccountId = accountId || accounts[0]?.id || '';

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeWorkspaceId) return;

    if (isDemoMode) {
      toast.info('Previewing CSV/XLSX imports requires authenticated backend route.');
      return;
    }

    setUploading(true);
    try {
      const form = new FormData();
      form.append('workspaceId', activeWorkspaceId);
      form.append('file', file);

      const res = await fetch('/api/imports', { method: 'POST', body: form });
      const json = (await res.json()) as {
        data?: { fileName: string; previewRows: ParsedImportRow[] };
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        toast.error(json.error?.message ?? 'Failed to parse statement');
        return;
      }

      setFileName(json.data.fileName);
      setRows(json.data.previewRows);
      const validNonDupes = new Set(
        json.data.previewRows
          .filter((r) => !r.validationError && !r.duplicateCandidateId)
          .map((r) => r.rowNumber)
      );
      setSelectedRowNums(validNonDupes);
      toast.success(`Parsed ${json.data.previewRows.length} rows`);
    } finally {
      setUploading(false);
    }
  }

  async function handleCommit() {
    if (!activeWorkspaceId || !effectiveAccountId) return;
    const approved = rows
      .filter((r) => selectedRowNums.has(r.rowNumber) && !r.validationError && r.amount && r.transactionDate)
      .map((r) => ({
        transactionDate: r.transactionDate!,
        amount: r.amount!,
        type: r.type === 'income' ? ('income' as const) : ('expense' as const),
        currency: r.currency,
        description: r.description,
        merchant: r.merchant,
        paymentMethod: r.paymentMethod,
        externalId: r.externalId,
      }));

    if (approved.length === 0) {
      toast.error('No valid rows selected for import.');
      return;
    }

    const res = await fetch('/api/imports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceId: activeWorkspaceId,
        accountId: effectiveAccountId,
        fileName,
        fileType: fileName.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv',
        rows: approved,
      }),
    });

    if (res.ok) {
      const j = (await res.json()) as { data?: { committed?: number; failed?: number } };
      toast.success(`Imported ${j.data?.committed ?? approved.length} transactions.`);
      setRows([]);
      setFileName('');
    } else {
      toast.error('Import commit failed');
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Bank Statement & CSV/XLSX Import</h1>
        <p className="text-sm text-muted-foreground">
          Supports Indian & global CSV/XLSX bank statements, UPI narration extraction, and duplicate review.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Upload Statement File</CardTitle>
          <CardDescription>
            Files are parsed safely, checked for duplicates, and reviewed before committing.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="space-y-1.5 sm:w-64">
            <Label>Target Account</Label>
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

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90">
            <Upload className="h-4 w-4" />
            {uploading ? 'Parsing...' : 'Select CSV or XLSX'}
            <input
              type="file"
              accept=".csv,.xlsx,.txt"
              className="hidden"
              onChange={handleFileSelect}
            />
          </label>
        </CardContent>
      </Card>

      {rows.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet className="h-5 w-5" />}
          title="No statement loaded"
          description="Upload a CSV or Excel statement to preview column mappings, UPI merchants, and potential duplicates."
        />
      ) : (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>{fileName}</CardTitle>
              <CardDescription>
                {selectedRowNums.size} of {rows.length} rows selected to import
              </CardDescription>
            </div>
            <Button onClick={handleCommit}>Commit Approved Rows</Button>
          </CardHeader>
          <CardContent className="divide-y divide-border">
            {rows.map((r) => (
              <div key={r.rowNumber} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    disabled={Boolean(r.validationError)}
                    checked={selectedRowNums.has(r.rowNumber)}
                    onChange={(e) => {
                      setSelectedRowNums((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(r.rowNumber);
                        else next.delete(r.rowNumber);
                        return next;
                      });
                    }}
                  />
                  <div>
                    <p className="font-medium">
                      {r.merchant ? `${r.merchant} — ` : ''}
                      {r.description}
                    </p>
                    <p className="text-muted-foreground">
                      {r.transactionDate || 'Invalid date'} · {r.type} · {r.paymentMethod || 'standard'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {r.validationError && <Badge variant="negative">{r.validationError}</Badge>}
                  {r.duplicateCandidateId && (
                    <Badge variant="warning">
                      <AlertTriangle className="h-3 w-3" />
                      Possible Duplicate
                    </Badge>
                  )}
                  {!r.validationError && !r.duplicateCandidateId && (
                    <Badge variant="positive">
                      <CheckCircle2 className="h-3 w-3" />
                      Ready
                    </Badge>
                  )}
                  <span className="financial-number font-semibold">
                    {r.amount ? `${r.currency} ${Number(r.amount).toFixed(2)}` : '—'}
                  </span>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
