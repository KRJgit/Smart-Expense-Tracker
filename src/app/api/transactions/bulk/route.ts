import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';

const bulkSchema = z.object({
  workspaceId: z.string().uuid(),
  transactionIds: z.array(z.string().uuid()).min(1).max(200),
  action: z.enum(['categorise', 'mark_reimbursable']),
  categoryId: z.string().uuid().optional(),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid bulk payload.', 400, parsed.error.flatten());
  }

  const { workspaceId, transactionIds, action, categoryId } = parsed.data;
  const auth = await requireWorkspaceRole(workspaceId, [
    'owner',
    'admin',
    'accountant',
    'member',
  ]);
  if (!auth.ok) return auth.response;

  if (action === 'categorise') {
    if (!categoryId) return apiError('VALIDATION_ERROR', 'categoryId is required.', 400);
    const { error } = await auth.ctx.supabase
      .from('transactions')
      .update({ category_id: categoryId })
      .eq('workspace_id', workspaceId)
      .in('id', transactionIds);
    if (error) return apiError('BULK_UPDATE_FAILED', error.message, 500);
  } else if (action === 'mark_reimbursable') {
    const { error } = await auth.ctx.supabase
      .from('transactions')
      .update({ is_reimbursable: true, reimbursement_status: 'pending' })
      .eq('workspace_id', workspaceId)
      .in('id', transactionIds);
    if (error) return apiError('BULK_UPDATE_FAILED', error.message, 500);
  }

  await writeAuditLog({
    workspaceId,
    actorUserId: auth.ctx.userId,
    action: `transaction.bulk_${action}`,
    entityType: 'transaction',
    summary: { count: transactionIds.length, categoryId },
  });

  return apiOk({ updatedCount: transactionIds.length });
}
