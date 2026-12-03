import { NextRequest } from 'next/server';
import { z } from 'zod';
import { computeBalanceDelta } from '@/lib/financial/ledger';
import { apiError, apiOk, requireAuth, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';
import type { TransactionType } from '@/types/domain';

const patchTransactionSchema = z.object({
  merchant: z.string().max(120).nullable().optional(),
  description: z.string().max(300).optional(),
  categoryId: z.string().uuid().nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  expectedVersion: z.number().int().positive().optional(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.ctx.supabase
    .from('transactions')
    .select('*, transaction_splits(*), transaction_attachments(*)')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();

  if (error || !data) return apiError('NOT_FOUND', 'Transaction not found.', 404);

  const memberCheck = await requireWorkspaceRole(data.workspace_id);
  if (!memberCheck.ok) return memberCheck.response;

  return apiOk(data);
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const { data: existing } = await auth.ctx.supabase
    .from('transactions')
    .select('*')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();

  if (!existing) return apiError('NOT_FOUND', 'Transaction not found.', 404);

  const roleCheck = await requireWorkspaceRole(existing.workspace_id, [
    'owner',
    'admin',
    'accountant',
    'member',
  ]);
  if (!roleCheck.ok) return roleCheck.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = patchTransactionSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid transaction update.', 400, parsed.error.flatten());
  }

  if (
    parsed.data.expectedVersion !== undefined &&
    parsed.data.expectedVersion !== existing.version
  ) {
    return apiError('SYNC_CONFLICT', 'Transaction was modified concurrently.', 409, {
      serverRecord: existing,
    });
  }

  const patch: Record<string, unknown> = { version: existing.version + 1 };
  if (parsed.data.merchant !== undefined) patch.merchant = parsed.data.merchant;
  if (parsed.data.description !== undefined) patch.description = parsed.data.description;
  if (parsed.data.categoryId !== undefined) patch.category_id = parsed.data.categoryId;
  if (parsed.data.notes !== undefined) patch.notes = parsed.data.notes;
  if (parsed.data.transactionDate !== undefined)
    patch.transaction_date = parsed.data.transactionDate;

  const { data, error } = await auth.ctx.supabase
    .from('transactions')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();

  if (error) return apiError('TRANSACTION_UPDATE_FAILED', error.message, 500);

  await writeAuditLog({
    workspaceId: existing.workspace_id,
    actorUserId: auth.ctx.userId,
    action: 'transaction.updated',
    entityType: 'transaction',
    entityId: id,
    summary: patch,
  });

  return apiOk(data);
}

/**
 * Deletes/reverses a transaction with accurate financial balance reversal.
 */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const { data: existing } = await auth.ctx.supabase
    .from('transactions')
    .select('*')
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();

  if (!existing) return apiError('NOT_FOUND', 'Transaction not found.', 404);

  const roleCheck = await requireWorkspaceRole(existing.workspace_id, [
    'owner',
    'admin',
    'accountant',
    'member',
  ]);
  if (!roleCheck.ok) return roleCheck.response;

  if (existing.status === 'reversed') {
    return apiError('ALREADY_REVERSED', 'Transaction is already reversed.', 400);
  }

  const originalDelta = computeBalanceDelta(existing.type as TransactionType, existing.amount);
  const reversalDelta = originalDelta.negated();

  const { data: account } = await auth.ctx.supabase
    .from('accounts')
    .select('current_balance')
    .eq('id', existing.account_id)
    .single();

  if (account && !reversalDelta.isZero()) {
    const newBal = Number(account.current_balance) + reversalDelta.toNumber();
    await auth.ctx.supabase
      .from('accounts')
      .update({ current_balance: newBal.toFixed(4) })
      .eq('id', existing.account_id);

    await auth.ctx.supabase.from('account_balance_history').insert({
      workspace_id: existing.workspace_id,
      account_id: existing.account_id,
      balance: newBal.toFixed(4),
      delta: reversalDelta.toFixed(4),
      reason: 'transaction_reversal',
      reference_transaction_id: id,
    });
  }

  const { error } = await auth.ctx.supabase
    .from('transactions')
    .update({ status: 'reversed', deleted_at: new Date().toISOString() })
    .eq('id', id);

  if (error) return apiError('TRANSACTION_DELETE_FAILED', error.message, 500);

  await writeAuditLog({
    workspaceId: existing.workspace_id,
    actorUserId: auth.ctx.userId,
    action: 'transaction.reversed',
    entityType: 'transaction',
    entityId: id,
    summary: { reversalDelta: reversalDelta.toFixed(2) },
  });

  return apiOk({ reversed: true, reversalDelta: reversalDelta.toFixed(2) });
}
