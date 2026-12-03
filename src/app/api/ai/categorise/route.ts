import { NextRequest } from 'next/server';
import { z } from 'zod';
import { detectUnusualSpending, suggestCategoryFromContext } from '@/lib/ai/tools';
import { apiError, apiOk, requireWorkspaceRole } from '@/lib/security/auth-guard';
import type { Transaction } from '@/types/domain';

const categoriseSchema = z.object({
  workspaceId: z.string().uuid(),
  merchant: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  correctedCategoryId: z.string().uuid().optional(),
});

export async function GET(request: NextRequest) {
  const workspaceId = new URL(request.url).searchParams.get('workspaceId');
  if (!workspaceId) return apiError('VALIDATION_ERROR', 'workspaceId is required.', 400);

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const { data } = await auth.ctx.supabase
    .from('transactions')
    .select('*')
    .eq('workspace_id', workspaceId)
    .is('deleted_at', null)
    .order('transaction_date', { ascending: false })
    .limit(200);

  const txns: Transaction[] = (data ?? []).map((t) => ({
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
    subcategoryId: t.subcategory_id,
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

  const findings = detectUnusualSpending(txns);
  return apiOk({ findings });
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = categoriseSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid payload.', 400, parsed.error.flatten());
  }

  const input = parsed.data;
  const auth = await requireWorkspaceRole(input.workspaceId);
  if (!auth.ok) return auth.response;

  // Store explicit user correction feedback
  if (input.correctedCategoryId && (input.merchant || input.description)) {
    const pattern = (input.merchant || input.description || '').trim().slice(0, 60);
    await auth.ctx.supabase.from('ai_categorisation_feedback').insert({
      workspace_id: input.workspaceId,
      merchant_pattern: pattern,
      corrected_category_id: input.correctedCategoryId,
      created_by: auth.ctx.userId,
    });
    return apiOk({ feedbackRecorded: true });
  }

  const [{ data: categories }, { data: feedback }] = await Promise.all([
    auth.ctx.supabase
      .from('categories')
      .select('id, name, kind')
      .or(`workspace_id.is.null,workspace_id.eq.${input.workspaceId}`),
    auth.ctx.supabase
      .from('ai_categorisation_feedback')
      .select('merchant_pattern, corrected_category_id')
      .eq('workspace_id', input.workspaceId)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  const suggestion = suggestCategoryFromContext({
    merchant: input.merchant,
    description: input.description,
    categories: categories ?? [],
    feedbackRules: feedback ?? [],
  });

  return apiOk(suggestion);
}
