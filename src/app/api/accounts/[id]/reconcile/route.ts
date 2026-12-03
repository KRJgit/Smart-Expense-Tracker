import Decimal from 'decimal.js';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireAuth, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';
import { decimalAmountSchema } from '@/lib/validation/financial';

const reconcileSchema = z.object({
  statementDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  statementBalance: decimalAmountSchema,
  createAdjustment: z.boolean().default(false),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const { data: account } = await auth.ctx.supabase
    .from('accounts')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (!account) return apiError('NOT_FOUND', 'Account not found.', 404);

  const roleCheck = await requireWorkspaceRole(account.workspace_id, [
    'owner',
    'admin',
    'accountant',
  ]);
  if (!roleCheck.ok) return roleCheck.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = reconcileSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid reconciliation input.', 400, parsed.error.flatten());
  }

  const ledger = new Decimal(account.current_balance);
  const statement = new Decimal(parsed.data.statementBalance);
  const discrepancy = statement.minus(ledger);

  let adjustmentTxnId: string | null = null;
  let status: 'matched' | 'adjusted' | 'disputed' = discrepancy.isZero() ? 'matched' : 'disputed';

  if (!discrepancy.isZero() && parsed.data.createAdjustment) {
    const absAmt = discrepancy.abs().toFixed(4);
    const txnType = discrepancy.gt(0) ? 'income' : 'expense';
    const { data: adjId, error: rpcErr } = await auth.ctx.supabase.rpc('create_transaction_atomic', {
      p_workspace_id: account.workspace_id,
      p_account_id: id,
      p_type: txnType,
      p_amount: absAmt,
      p_currency: account.currency,
      p_base_amount: absAmt,
      p_base_currency: account.currency,
      p_exchange_rate: 1,
      p_transaction_date: parsed.data.statementDate,
      p_merchant: 'Reconciliation Adjustment',
      p_description: `Statement reconciliation adjustment (${parsed.data.statementDate})`,
      p_category_id: null,
      p_subcategory_id: null,
      p_payment_method: 'adjustment',
      p_notes: `Adjusted ledger from ${ledger.toFixed(2)} to ${statement.toFixed(2)}`,
      p_is_reimbursable: false,
      p_linked_transaction_id: null,
      p_idempotency_key: `reconcile_${id}_${parsed.data.statementDate}_${statement.toFixed(2)}`,
      p_splits: [],
    });

    if (rpcErr) {
      return apiError('ADJUSTMENT_FAILED', rpcErr.message, 500);
    }
    adjustmentTxnId = adjId as string;
    status = 'adjusted';
  }

  const { data: rec, error: recErr } = await auth.ctx.supabase
    .from('transaction_reconciliation')
    .insert({
      workspace_id: account.workspace_id,
      account_id: id,
      statement_date: parsed.data.statementDate,
      statement_balance: statement.toFixed(4),
      ledger_balance: ledger.toFixed(4),
      discrepancy: discrepancy.toFixed(4),
      status,
      adjustment_transaction_id: adjustmentTxnId,
      reconciled_by: auth.ctx.userId,
    })
    .select('*')
    .single();

  if (recErr) return apiError('RECONCILE_SAVE_FAILED', recErr.message, 500);

  await writeAuditLog({
    workspaceId: account.workspace_id,
    actorUserId: auth.ctx.userId,
    action: 'account.reconciled',
    entityType: 'account',
    entityId: id,
    summary: { status, discrepancy: discrepancy.toFixed(2), adjustmentTxnId },
  });

  return apiOk(rec);
}
