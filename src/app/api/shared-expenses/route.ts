import Decimal from 'decimal.js';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { apiError, apiOk, requireWorkspaceRole, writeAuditLog } from '@/lib/security/auth-guard';
import { positiveAmountSchema } from '@/lib/validation/financial';

const createSharedSchema = z.object({
  workspaceId: z.string().uuid(),
  title: z.string().min(1).max(120),
  totalAmount: positiveAmountSchema,
  currency: z.string().length(3).default('INR'),
  paidByUserId: z.string().uuid(),
  splitMethod: z.enum(['equal', 'exact', 'percentage']).default('equal'),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  participants: z
    .array(
      z.object({
        userId: z.string().uuid(),
        amountOrPercent: positiveAmountSchema,
      })
    )
    .min(1),
});

const settlementSchema = z.object({
  workspaceId: z.string().uuid(),
  fromUserId: z.string().uuid(),
  toUserId: z.string().uuid(),
  amount: positiveAmountSchema,
  currency: z.string().length(3).default('INR'),
  settlementDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().max(300).optional(),
});

export async function GET(request: NextRequest) {
  const workspaceId = new URL(request.url).searchParams.get('workspaceId');
  if (!workspaceId) return apiError('VALIDATION_ERROR', 'workspaceId is required.', 400);

  const auth = await requireWorkspaceRole(workspaceId);
  if (!auth.ok) return auth.response;

  const [expensesRes, settlementsRes] = await Promise.all([
    auth.ctx.supabase
      .from('shared_expenses')
      .select('*, expense_participants(*)')
      .eq('workspace_id', workspaceId)
      .order('expense_date', { ascending: false }),
    auth.ctx.supabase
      .from('expense_settlements')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('settlement_date', { ascending: false }),
  ]);

  if (expensesRes.error) return apiError('SHARED_FETCH_FAILED', expensesRes.error.message, 500);

  return apiOk({
    sharedExpenses: expensesRes.data ?? [],
    settlements: settlementsRes.data ?? [],
  });
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError('INVALID_JSON', 'Invalid JSON body.', 400);
  }

  if (typeof body === 'object' && body !== null && 'fromUserId' in body) {
    const parsed = settlementSchema.safeParse(body);
    if (!parsed.success) {
      return apiError('VALIDATION_ERROR', 'Invalid settlement payload.', 400, parsed.error.flatten());
    }
    const s = parsed.data;
    const auth = await requireWorkspaceRole(s.workspaceId, [
      'owner',
      'admin',
      'accountant',
      'member',
    ]);
    if (!auth.ok) return auth.response;

    const { data, error } = await auth.ctx.supabase
      .from('expense_settlements')
      .insert({
        workspace_id: s.workspaceId,
        from_user_id: s.fromUserId,
        to_user_id: s.toUserId,
        amount: s.amount,
        currency: s.currency.toUpperCase(),
        settlement_date: s.settlementDate ?? new Date().toISOString().slice(0, 10),
        notes: s.notes ?? null,
      })
      .select('*')
      .single();

    if (error) return apiError('SETTLEMENT_FAILED', error.message, 500);

    await writeAuditLog({
      workspaceId: s.workspaceId,
      actorUserId: auth.ctx.userId,
      action: 'shared_expense.settled',
      entityType: 'expense_settlement',
      entityId: data.id,
      summary: { amount: s.amount, fromUserId: s.fromUserId, toUserId: s.toUserId },
    });

    return apiOk(data, undefined, 201);
  }

  const parsed = createSharedSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('VALIDATION_ERROR', 'Invalid shared expense.', 400, parsed.error.flatten());
  }

  const input = parsed.data;
  const auth = await requireWorkspaceRole(input.workspaceId, [
    'owner',
    'admin',
    'accountant',
    'member',
  ]);
  if (!auth.ok) return auth.response;

  const total = new Decimal(input.totalAmount);
  const participantShares: Array<{ userId: string; owedAmount: string }> = [];

  if (input.splitMethod === 'equal') {
    const count = input.participants.length;
    const baseShare = total.div(count).toDecimalPlaces(2, Decimal.ROUND_DOWN);
    let allocated = new Decimal(0);
    input.participants.forEach((p, idx) => {
      const share =
        idx === count - 1 ? total.minus(allocated) : baseShare;
      allocated = allocated.plus(share);
      participantShares.push({ userId: p.userId, owedAmount: share.toFixed(4) });
    });
  } else if (input.splitMethod === 'percentage') {
    const pctSum = input.participants.reduce(
      (acc, p) => acc.plus(p.amountOrPercent),
      new Decimal(0)
    );
    if (!pctSum.toDecimalPlaces(2).equals(100)) {
      return apiError('SPLIT_MISMATCH', 'Participant percentages must total 100%.', 400);
    }
    for (const p of input.participants) {
      const owed = total.times(p.amountOrPercent).div(100).toDecimalPlaces(4);
      participantShares.push({ userId: p.userId, owedAmount: owed.toFixed(4) });
    }
  } else {
    const sum = input.participants.reduce(
      (acc, p) => acc.plus(p.amountOrPercent),
      new Decimal(0)
    );
    if (!sum.toDecimalPlaces(2).equals(total.toDecimalPlaces(2))) {
      return apiError('SPLIT_MISMATCH', 'Exact shares must equal total expense amount.', 400);
    }
    for (const p of input.participants) {
      participantShares.push({
        userId: p.userId,
        owedAmount: new Decimal(p.amountOrPercent).toFixed(4),
      });
    }
  }

  const { data: shared, error } = await auth.ctx.supabase
    .from('shared_expenses')
    .insert({
      workspace_id: input.workspaceId,
      title: input.title,
      total_amount: input.totalAmount,
      currency: input.currency.toUpperCase(),
      paid_by_user_id: input.paidByUserId,
      split_method: input.splitMethod,
      expense_date: input.expenseDate,
    })
    .select('*')
    .single();

  if (error || !shared) return apiError('SHARED_CREATE_FAILED', error?.message ?? 'Failed', 500);

  await auth.ctx.supabase.from('expense_participants').insert(
    participantShares.map((s) => ({
      workspace_id: input.workspaceId,
      shared_expense_id: shared.id,
      user_id: s.userId,
      owed_amount: s.owedAmount,
      settled_amount: s.userId === input.paidByUserId ? s.owedAmount : '0',
    }))
  );

  return apiOk(shared, undefined, 201);
}
