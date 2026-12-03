import { NextRequest } from 'next/server';
import { z } from 'zod';
import { calculateBudgetMetrics } from '@/lib/financial/ledger';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';
import { positiveAmountSchema } from '@/lib/validation/financial';
import type { Transaction } from '@/types/domain';

const createBudgetSchema = z.object({
  workspaceId: z.string().uuid(),
  name: z.string().min(1).max(80),
  periodType: z.enum(['monthly', 'custom']).default('monthly'),
  amountLimit: positiveAmountSchema,
  currency: z.string().length(3).default('INR'),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  categoryIds: z.array(z.string().uuid()).default([]),
  alertThresholds: z.array(z.number().int().min(1).max(200)).default([50, 75, 90, 100]),
});

export async function GET(request: NextRequest) {
  const workspaceId = new URL(request.url).searchParams.get('workspaceId');
  if (!workspaceId) return apiError('VALIDATION_ERROR', 'workspaceId is required.', 400);

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const [{ data: budgets, error }, { data: txns }] = await Promise.all([
    auth.ctx.supabase
      .from('budgets')
      .select('*, budget_categories(category_id, categories(name))')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false }),
    auth.ctx.supabase
      .from('transactions')
      .select('*, transaction_splits(*)')
      .eq('workspace_id', workspaceId)
      .is('deleted_at', null),
  ]);

  if (error) return apiError('BUDGETS_FETCH_FAILED', error.message, 500);

  const mappedTxns: Transaction[] = (txns ?? []).map((t) => ({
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
    splits: (t.transaction_splits ?? []).map(
      (s: { id: string; transaction_id: string; category_id: string; amount: string; notes: string | null }) => ({
        id: s.id,
        transactionId: s.transaction_id,
        categoryId: s.category_id,
        amount: String(s.amount),
        notes: s.notes,
      })
    ),
    createdBy: t.created_by,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
  }));

  const results = (budgets ?? []).map((b) => {
    const catIds = (b.budget_categories ?? []).map((c: { category_id: string }) => c.category_id);
    const metrics = calculateBudgetMetrics({
      limit: b.amount_limit,
      startDate: b.start_date,
      endDate: b.end_date,
      categoryIds: catIds,
      alertThresholds: b.alert_thresholds ?? [50, 75, 90, 100],
      transactions: mappedTxns,
    });
    return {
      id: b.id,
      workspaceId: b.workspace_id,
      name: b.name,
      periodType: b.period_type,
      categoryId: catIds[0] ?? null,
      amountLimit: String(b.amount_limit),
      currency: b.currency,
      startDate: b.start_date,
      endDate: b.end_date,
      alertThresholds: b.alert_thresholds,
      isActive: b.is_active,
      ...metrics,
    };
  });

  return apiOk(results);
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  const parsed = createBudgetSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid budget payload.', 400, parsed.error.flatten());
  }

  const input = parsed.data;
  const auth = await requireWorkspaceRole(input.workspaceId, [
    'owner',
    'admin',
    'accountant',
    'member',
  ]);
  if (!auth.ok) return auth.response;

  const { data: budget, error } = await auth.ctx.supabase
    .from('budgets')
    .insert({
      workspace_id: input.workspaceId,
      name: input.name,
      period_type: input.periodType,
      amount_limit: input.amountLimit,
      currency: input.currency.toUpperCase(),
      start_date: input.startDate,
      end_date: input.endDate,
      alert_thresholds: input.alertThresholds,
      created_by: auth.ctx.userId,
    })
    .select('*')
    .single();

  if (error || !budget) return apiError('BUDGET_CREATE_FAILED', error?.message ?? 'Failed', 500);

  if (input.categoryIds.length > 0) {
    await auth.ctx.supabase.from('budget_categories').insert(
      input.categoryIds.map((categoryId) => ({
        workspace_id: input.workspaceId,
        budget_id: budget.id,
        category_id: categoryId,
      }))
    );
  }

  await writeAuditLog({
    workspaceId: input.workspaceId,
    actorUserId: auth.ctx.userId,
    action: 'budget.created',
    entityType: 'budget',
    entityId: budget.id,
    summary: { name: input.name, amountLimit: input.amountLimit },
  });

  return apiOk(budget, undefined, 201);
}
