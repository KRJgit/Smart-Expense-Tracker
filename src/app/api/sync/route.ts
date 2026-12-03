import { NextRequest } from 'next/server';
import { z } from 'zod';
import { convertCurrencyExact } from '@/lib/currency/converter';
import { apiError, apiOk, requireWorkspaceRole } from '@/lib/security/auth-guard';

const syncSchema = z.object({
  operationId: z.string().min(4).max(128),
  workspaceId: z.string().uuid(),
  entityType: z.enum(['transaction', 'account', 'transfer', 'budget', 'savings_contribution']),
  localRecordId: z.string().min(1),
  action: z.enum(['create', 'update', 'delete']),
  payload: z.record(z.string(), z.unknown()),
  baseVersion: z.number().int().optional(),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = syncSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid sync operation.', 400, parsed.error.flatten());
  }

  const op = parsed.data;
  const auth = await requireWorkspaceRole(op.workspaceId, [
    'owner',
    'admin',
    'accountant',
    'member',
  ]);
  if (!auth.ok) return auth.response;

  // Idempotency check
  const { data: existingOp } = await auth.ctx.supabase
    .from('sync_operations')
    .select('status, server_record_id')
    .eq('workspace_id', op.workspaceId)
    .eq('operation_id', op.operationId)
    .maybeSingle();

  if (existingOp && existingOp.status === 'applied') {
    return apiOk({ serverRecordId: existingOp.server_record_id, idempotentReplay: true });
  }

  await auth.ctx.supabase.from('sync_operations').upsert(
    {
      operation_id: op.operationId,
      workspace_id: op.workspaceId,
      user_id: auth.ctx.userId,
      entity_type: op.entityType,
      local_record_id: op.localRecordId,
      action: op.action,
      status: 'processing',
    },
    { onConflict: 'workspace_id,operation_id' }
  );

  let serverRecordId: string | null = null;

  if (op.entityType === 'transaction' && op.action === 'create') {
    const p = op.payload;
    const conv = convertCurrencyExact({
      amount: String(p.amount ?? '0'),
      fromCurrency: String(p.currency ?? 'INR'),
      toCurrency: String(p.baseCurrency ?? p.currency ?? 'INR'),
      exchangeRate: String(p.exchangeRate ?? '1'),
    });

    const { data: txnId, error } = await auth.ctx.supabase.rpc('create_transaction_atomic', {
      p_workspace_id: op.workspaceId,
      p_account_id: String(p.accountId),
      p_type: String(p.type ?? 'expense'),
      p_amount: conv.originalAmount,
      p_currency: conv.originalCurrency,
      p_base_amount: conv.convertedAmount,
      p_base_currency: conv.targetCurrency,
      p_exchange_rate: conv.rate,
      p_transaction_date: String(p.transactionDate ?? new Date().toISOString().slice(0, 10)),
      p_merchant: p.merchant ? String(p.merchant) : null,
      p_description: String(p.description ?? ''),
      p_category_id: p.categoryId ? String(p.categoryId) : null,
      p_subcategory_id: null,
      p_payment_method: p.paymentMethod ? String(p.paymentMethod) : null,
      p_notes: p.notes ? String(p.notes) : null,
      p_is_reimbursable: Boolean(p.isReimbursable),
      p_linked_transaction_id: p.linkedTransactionId ? String(p.linkedTransactionId) : null,
      p_idempotency_key: op.operationId,
      p_splits: [],
    });

    if (error || !txnId) {
      await auth.ctx.supabase
        .from('sync_operations')
        .update({ status: 'failed', error_message: error?.message ?? 'Sync failed' })
        .eq('workspace_id', op.workspaceId)
        .eq('operation_id', op.operationId);
      return apiError('SYNC_FAILED', error?.message ?? 'Sync failed', 500);
    }

    serverRecordId = String(txnId);
  } else if (op.entityType === 'transaction' && op.action === 'update') {
    const serverId = String(op.payload.id ?? op.localRecordId);
    const { data: current } = await auth.ctx.supabase
      .from('transactions')
      .select('*')
      .eq('id', serverId)
      .eq('workspace_id', op.workspaceId)
      .maybeSingle();

    if (!current) {
      return apiError('NOT_FOUND', 'Target transaction not found.', 404);
    }
    if (op.baseVersion !== undefined && current.version !== op.baseVersion) {
      await auth.ctx.supabase
        .from('sync_operations')
        .update({ status: 'conflict' })
        .eq('workspace_id', op.workspaceId)
        .eq('operation_id', op.operationId);
      return apiError('SYNC_CONFLICT', 'Transaction version mismatch.', 409, {
        serverRecord: current,
      });
    }

    await auth.ctx.supabase
      .from('transactions')
      .update({
        merchant: op.payload.merchant ?? current.merchant,
        description: op.payload.description ?? current.description,
        notes: op.payload.notes ?? current.notes,
        version: current.version + 1,
      })
      .eq('id', serverId);

    serverRecordId = serverId;
  }

  await auth.ctx.supabase
    .from('sync_operations')
    .update({ status: 'applied', server_record_id: serverRecordId })
    .eq('workspace_id', op.workspaceId)
    .eq('operation_id', op.operationId);

  return apiOk({ serverRecordId, status: 'applied' });
}
