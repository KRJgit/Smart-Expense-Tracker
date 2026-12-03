import { NextRequest, NextResponse } from 'next/server';
import {
  generateTransactionsCsv,
  generateTransactionsPdf,
  generateTransactionsXlsx,
} from '@/lib/exports/generator';
import { apiError, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';
import type { Transaction } from '@/types/domain';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const workspaceId = url.searchParams.get('workspaceId');
  const format = (url.searchParams.get('format') || 'csv').toLowerCase();
  const startDate = url.searchParams.get('startDate') || '2000-01-01';
  const endDate = url.searchParams.get('endDate') || new Date().toISOString().slice(0, 10);

  if (!workspaceId) return apiError('VALIDATION_ERROR', 'workspaceId is required.', 400);
  if (!['csv', 'xlsx', 'pdf'].includes(format)) {
    return apiError('VALIDATION_ERROR', 'format must be csv, xlsx, or pdf.', 400);
  }

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const [{ data: workspace }, { data: txns, error }] = await Promise.all([
    auth.ctx.supabase.from('workspaces').select('name, base_currency').eq('id', workspaceId).single(),
    auth.ctx.supabase
      .from('transactions')
      .select('*, accounts(name), categories:categories!transactions_category_id_fkey(name)')
      .eq('workspace_id', workspaceId)
      .is('deleted_at', null)
      .gte('transaction_date', startDate)
      .lte('transaction_date', endDate)
      .order('transaction_date', { ascending: false })
      .limit(5000),
  ]);

  if (error) return apiError('EXPORT_FETCH_FAILED', error.message, 500);

  const mapped: Transaction[] = (txns ?? []).map((t) => ({
    id: t.id,
    workspaceId: t.workspace_id,
    accountId: t.account_id,
    accountName: (t.accounts as { name?: string } | null)?.name,
    type: t.type,
    amount: String(t.amount),
    currency: t.currency,
    baseAmount: String(t.base_amount),
    baseCurrency: t.base_currency,
    exchangeRate: String(t.exchange_rate),
    transactionDate: t.transaction_date,
    merchant: t.merchant,
    description: t.description,
    categoryId: t.category_id,
    categoryName: (t.categories as { name?: string } | null)?.name,
    subcategoryId: null,
    paymentMethod: t.payment_method,
    tags: [],
    notes: t.notes,
    status: t.status,
    isReimbursable: t.is_reimbursable,
    linkedTransactionId: t.linked_transaction_id,
    transferGroupId: t.transfer_group_id,
    recurrenceId: t.recurrence_id,
    idempotencyKey: t.idempotency_key,
    splits: [],
    createdBy: t.created_by,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
  }));

  const meta = {
    workspaceName: workspace?.name ?? 'Workspace',
    currency: workspace?.base_currency ?? 'INR',
    startDate,
    endDate,
    generatedAt: new Date().toISOString(),
  };

  await writeAuditLog({
    workspaceId,
    actorUserId: auth.ctx.userId,
    action: 'report.exported',
    entityType: 'export',
    summary: { format, startDate, endDate, count: mapped.length },
  });

  if (format === 'csv') {
    const csv = generateTransactionsCsv(mapped, meta);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="smart-expense-report-${startDate}-${endDate}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (format === 'xlsx') {
    const bytes = await generateTransactionsXlsx(mapped, meta);
    return new NextResponse(Buffer.from(bytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="smart-expense-report-${startDate}-${endDate}.xlsx"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  const pdfBytes = generateTransactionsPdf(mapped, meta);
  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="smart-expense-report-${startDate}-${endDate}.pdf"`,
      'Cache-Control': 'no-store',
    },
  });
}
