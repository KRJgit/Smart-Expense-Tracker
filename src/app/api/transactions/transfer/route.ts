import { NextRequest } from 'next/server';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';
import { createTransferSchema } from '@/lib/validation/financial';

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = createTransferSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid transfer payload.', 400, parsed.error.flatten());
  }

  const input = parsed.data;
  if (input.fromAccountId === input.toAccountId) {
    return apiError('SAME_ACCOUNT', 'Source and destination accounts must be different.', 400);
  }

  const auth = await requireWorkspaceRole(input.workspaceId, [
    'owner',
    'admin',
    'accountant',
    'member',
  ]);
  if (!auth.ok) return auth.response;

  const { data: transferId, error } = await auth.ctx.supabase.rpc('create_transfer_atomic', {
    p_workspace_id: input.workspaceId,
    p_from_account_id: input.fromAccountId,
    p_to_account_id: input.toAccountId,
    p_amount: input.amount,
    p_currency: input.currency.toUpperCase(),
    p_transaction_date: input.transactionDate,
    p_description: input.description ?? null,
    p_is_credit_card_payment: input.isCreditCardPayment,
    p_idempotency_key: input.idempotencyKey ?? null,
  });

  if (error || !transferId) {
    return apiError('TRANSFER_FAILED', error?.message ?? 'Transfer failed', 500);
  }

  await writeAuditLog({
    workspaceId: input.workspaceId,
    actorUserId: auth.ctx.userId,
    action: 'transfer.created',
    entityType: 'transaction_transfer',
    entityId: String(transferId),
    summary: {
      fromAccountId: input.fromAccountId,
      toAccountId: input.toAccountId,
      amount: input.amount,
      isCreditCardPayment: input.isCreditCardPayment,
    },
  });

  return apiOk({ transferId }, undefined, 201);
}
