'use client';

import * as React from 'react';
import { Camera, Receipt, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { useAppStore } from '@/stores/app-store';

interface ReceiptItem {
  id: string;
  file_name: string;
  mime_type: string;
  ocr_status: string;
  ocr_extracted_data: {
    merchant?: string | null;
    receiptDate?: string | null;
    totalAmount?: string | null;
    currency?: string | null;
  } | null;
  signedUrl: string | null;
  created_at: string;
}

export default function ReceiptsPage() {
  const { activeWorkspaceId, isDemoMode } = useAppStore();
  const [receipts, setReceipts] = React.useState<ReceiptItem[]>([]);
  const [uploading, setUploading] = React.useState(false);

  const loadReceipts = React.useCallback(async () => {
    if (!activeWorkspaceId || isDemoMode) return;
    const res = await fetch(`/api/receipts?workspaceId=${encodeURIComponent(activeWorkspaceId)}`);
    if (res.ok) {
      const j = (await res.json()) as { data?: ReceiptItem[] };
      setReceipts(j.data ?? []);
    }
  }, [activeWorkspaceId, isDemoMode]);

  React.useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void loadReceipts();
    });
    return () => {
      active = false;
    };
  }, [loadReceipts]);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeWorkspaceId) return;
    if (isDemoMode) {
      toast.info('Receipt upload to private Supabase Storage requires live mode.');
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append('workspaceId', activeWorkspaceId);
      form.append('file', file);
      const res = await fetch('/api/receipts', { method: 'POST', body: form });
      const j = (await res.json()) as {
        data?: { ocr?: { configured?: boolean; setupInstructions?: string } };
        error?: { message?: string };
      };
      if (!res.ok) {
        toast.error(j.error?.message ?? 'Upload failed');
        return;
      }
      if (j.data?.ocr && !j.data.ocr.configured) {
        toast.info('Receipt stored privately. Configure OCR_PROVIDER/OCR_API_KEY for auto-extraction.');
      } else {
        toast.success('Receipt uploaded & scanned');
      }
      loadReceipts();
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Receipts & OCR Scanning</h1>
        <p className="text-sm text-muted-foreground">
          Upload receipt photos or PDFs to private workspace storage with expiring signed URLs.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Upload or Capture Receipt</CardTitle>
          <CardDescription>
            Accepts JPEG, PNG, WebP, or PDF up to 15 MB. Extracted fields require user confirmation before ledger commit.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90">
            <Upload className="h-4 w-4" />
            {uploading ? 'Uploading...' : 'Upload Receipt File'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              onChange={handleUpload}
            />
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium hover:bg-muted">
            <Camera className="h-4 w-4" />
            Capture Camera Photo
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={handleUpload}
            />
          </label>
        </CardContent>
      </Card>

      {receipts.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-5 w-5" />}
          title="No receipts uploaded yet"
          description="Uploaded receipts are encrypted at rest in private buckets and accessible only to workspace members."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {receipts.map((r) => (
            <Card key={r.id}>
              <CardHeader className="flex flex-row items-start justify-between pb-2">
                <div>
                  <CardTitle className="text-sm">{r.file_name}</CardTitle>
                  <CardDescription>{r.mime_type}</CardDescription>
                </div>
                <Badge variant={r.ocr_status === 'extracted' ? 'positive' : 'outline'}>
                  OCR: {r.ocr_status}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {r.ocr_extracted_data && (
                  <div className="rounded-xl bg-muted/50 p-3 space-y-1">
                    <p>Merchant: {r.ocr_extracted_data.merchant || '—'}</p>
                    <p>Date: {r.ocr_extracted_data.receiptDate || '—'}</p>
                    <p>Total: {r.ocr_extracted_data.totalAmount || '—'}</p>
                  </div>
                )}
                {r.signedUrl && (
                  <a
                    href={r.signedUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block font-medium text-info hover:underline"
                  >
                    View private attachment (5-min signed link)
                  </a>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
