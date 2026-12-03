import { NextRequest } from 'next/server';
import { z } from 'zod';
import { normalizeAndDetectDuplicates, parseStatementFile, type ColumnMapping } from '@/lib/imports/parser';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';
import { generateIdempotencyKey } from '@/lib/utils';
import type { Transaction } from '@/types/domain';

const commitSchema = z.object({
  workspaceId: z.string().uuid(),
  accountId: z.string().uuid(),
  fileName: z.string().min(1),
  fileType: z.enum(['csv', 'xlsx', 'manual']),
  rows: z
    .array(
      z.object({
        transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        amount: z.string(),
        type: z.enum(['expense', 'income']),
        currency: z.string().length(3),
        description: z.string(),
        merchant: z.string().nullable().optional(),
        categoryId: z.string().uuid().nullable().optional(),
        paymentMethod: z.string().nullable().optional(),
        externalId: z.string().nullable().optional(),
      })
    )
    .min(1)
    .max(500),
});

export async function POST(request: NextRequest) {
  const contentType = request.headers.get('content-type') || '';

  // Multipart file upload -> parse & preview with duplicate detection
  if (contentType.includes('multipart/form-data')) {
    const formData = await request.formData();
    const workspaceId = String(formData.get('workspaceId') || '');
    const file = formData.get('file');
    const mappingJson = formData.get('mapping');

    if (!workspaceId) return apiError('VALIDATION_ERROR', 'workspaceId is required.', 400);
    const auth = await requireWorkspaceRole(workspaceId, [
      'owner',
      'admin',
      'accountant',
      'member',
    ]);
    if (!auth.ok) return auth.response;

    if (!(file instanceof File)) {
      return apiError('FILE_REQUIRED', 'Upload a .csv or .xlsx bank statement file.', 400);
    }

    if (file.size > 10 * 1024 * 1024) {
      return apiError('FILE_TOO_LARGE', 'Maximum statement file size is 10 MB.', 400);
    }

    const buffer = await file.arrayBuffer();
    let parsed: { headers: string[]; rows: Record<string, string>[] };
    try {
      parsed = await parseStatementFile({ fileName: file.name, buffer });
    } catch (err) {
      return apiError(
        'PARSE_FAILED',
        err instanceof Error ? err.message : 'Unable to parse file.',
        400
      );
    }

    let mapping: ColumnMapping | null = null;
    if (typeof mappingJson === 'string' && mappingJson.trim()) {
      mapping = JSON.parse(mappingJson) as ColumnMapping;
    } else if (parsed.headers.length > 0) {
      // Best-effort initial column guess for user review
      const findCol = (patterns: RegExp[]) =>
        parsed.headers.find((h) => patterns.some((p) => p.test(h))) ?? '';
      mapping = {
        dateColumn: findCol([/date/i, /txn.*dt/i, /value.*dt/i]) || parsed.headers[0] || '',
        descriptionColumn:
          findCol([/desc/i, /narration/i, /particular/i, /remark/i, /memo/i]) ||
          parsed.headers[1] ||
          parsed.headers[0] ||
          '',
        amountColumn: findCol([/^amount$/i, /amt/i]) || undefined,
        debitColumn: findCol([/debit/i, /withdrawal/i, /dr/i]) || undefined,
        creditColumn: findCol([/credit/i, /deposit/i, /cr/i]) || undefined,
      };
    }

    const { data: existingData } = await auth.ctx.supabase
      .from('transactions')
      .select('id, workspace_id, account_id, type, amount, currency, base_amount, base_currency, exchange_rate, transaction_date, merchant, description, category_id, status, created_at, updated_at')
      .eq('workspace_id', workspaceId)
      .is('deleted_at', null)
      .order('transaction_date', { ascending: false })
      .limit(500);

    const existingTransactions: Transaction[] = (existingData ?? []).map((t) => ({
      id: t.id,
      workspaceId: t.workspace_id,
      accountId: t.account_id,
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
      subcategoryId: null,
      paymentMethod: null,
      tags: [],
      notes: null,
      status: t.status,
      isReimbursable: false,
      linkedTransactionId: null,
      transferGroupId: null,
      recurrenceId: null,
      idempotencyKey: null,
      splits: [],
      createdBy: '',
      createdAt: t.created_at,
      updatedAt: t.updated_at,
    }));

    const previewRows = mapping
      ? normalizeAndDetectDuplicates({
          rows: parsed.rows.slice(0, 500),
          mapping,
          defaultCurrency: 'INR',
          existingTransactions,
        })
      : [];

    return apiOk({
      fileName: file.name,
      headers: parsed.headers,
      suggestedMapping: mapping,
      totalRows: parsed.rows.length,
      previewRows,
    });
  }

  // JSON commit approved rows
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsedCommit = commitSchema.safeParse(body);
  if (!parsedCommit.success) {
    return apiError('VALIDATION_ERROR', 'Invalid import commit payload.', 400, parsedCommit.error.flatten());
  }

  const input = parsedCommit.data;
  const auth = await requireWorkspaceRole(input.workspaceId, [
    'owner',
    'admin',
    'accountant',
    'member',
  ]);
  if (!auth.ok) return auth.response;

  const { data: importRecord, error: impErr } = await auth.ctx.supabase
    .from('transaction_imports')
    .insert({
      workspace_id: input.workspaceId,
      account_id: input.accountId,
      filename: input.fileName,
      file_type: input.fileType,
      status: 'committed',
      total_rows: input.rows.length,
      imported_rows: input.rows.length,
      created_by: auth.ctx.userId,
    })
    .select('id')
    .single();

  if (impErr || !importRecord) {
    return apiError('IMPORT_FAILED', impErr?.message ?? 'Could not record import.', 500);
  }

  let committed = 0;
  let failed = 0;

  for (const row of input.rows) {
    const { error: rpcErr } = await auth.ctx.supabase.rpc('create_transaction_atomic', {
      p_workspace_id: input.workspaceId,
      p_account_id: input.accountId,
      p_type: row.type,
      p_amount: row.amount,
      p_currency: row.currency.toUpperCase(),
      p_base_amount: row.amount,
      p_base_currency: row.currency.toUpperCase(),
      p_exchange_rate: 1,
      p_transaction_date: row.transactionDate,
      p_merchant: row.merchant ?? null,
      p_description: row.description,
      p_category_id: row.categoryId ?? null,
      p_subcategory_id: null,
      p_payment_method: row.paymentMethod ?? null,
      p_notes: `Imported from ${input.fileName}`,
      p_is_reimbursable: false,
      p_linked_transaction_id: null,
      p_idempotency_key: generateIdempotencyKey(`imp_${importRecord.id}`),
      p_splits: [],
    });

    if (rpcErr) failed += 1;
    else committed += 1;
  }

  await writeAuditLog({
    workspaceId: input.workspaceId,
    actorUserId: auth.ctx.userId,
    action: 'import.committed',
    entityType: 'transaction_import',
    entityId: importRecord.id,
    summary: { fileName: input.fileName, committed, failed },
  });

  return apiOk({ importId: importRecord.id, committed, failed }, undefined, 201);
}
